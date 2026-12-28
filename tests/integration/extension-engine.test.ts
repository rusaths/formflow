import { describe, expect, it, vi } from 'vitest';
import { isForbiddenSubmissionLabel } from '../../packages/field-mapping/src/index';
import { detectActiveEmisSection, detectVisibleControls } from '../../apps/extension/src/content/detectors';
import { diagnoseSectionMappings } from '../../apps/extension/src/content/mappers';
import { applySectionToDom } from '../../apps/extension/src/content/fillers';

describe('Phase 6 Chrome Extension EMIS DOM Engine', () => {
  it('fills text, date, radio, checkbox, and dependent dropdown chains in order without clicking Submit', async () => {
    document.body.innerHTML = `
      <h2>Contacts &amp; Address</h2>
      <form id="emis-form">
        <label for="addr1">Address Line 1</label>
        <input id="addr1" type="text" value="" />

        <label for="resSince">Residence Since</label>
        <input id="resSince" type="date" value="" />

        <label for="province">Province</label>
        <select id="province">
          <option value="">Select Province</option>
          <option value="WP">Western</option>
          <option value="CP">Central</option>
        </select>

        <label for="district">District</label>
        <select id="district">
          <option value="">Select District</option>
        </select>

        <label for="ds">DS Division</label>
        <select id="ds">
          <option value="">Select DS Division</option>
        </select>

        <label for="gn">Grama Niladhari Division</label>
        <select id="gn">
          <option value="">Select GN Division</option>
        </select>

        <label for="existingMobile">Student Mobile Number</label>
        <input id="existingMobile" type="text" value="0710000000" />

        <button id="submit-btn" type="submit">Submit for Approval</button>
      </form>
    `;

    const submitSpy = vi.fn((e: Event) => e.preventDefault());
    document.getElementById('submit-btn')!.addEventListener('click', submitSpy);

    // Simulate async cascading EMIS dropdown loading
    const provinceEl = document.getElementById('province') as HTMLSelectElement;
    const districtEl = document.getElementById('district') as HTMLSelectElement;
    const dsEl = document.getElementById('ds') as HTMLSelectElement;
    const gnEl = document.getElementById('gn') as HTMLSelectElement;

    provinceEl.addEventListener('change', () => {
      setTimeout(() => {
        districtEl.innerHTML = '<option value="">Select</option><option value="CO">Colombo</option>';
      }, 60);
    });
    districtEl.addEventListener('change', () => {
      setTimeout(() => {
        dsEl.innerHTML = '<option value="">Select</option><option value="KOT">Sri Jayawardenepura Kotte</option>';
      }, 60);
    });
    dsEl.addEventListener('change', () => {
      setTimeout(() => {
        gnEl.innerHTML = '<option value="">Select</option><option value="522B">522B Gangodawila South</option>';
      }, 60);
    });

    // Detect active section & controls
    expect(detectActiveEmisSection(document)).toBe('contacts');
    const controls = detectVisibleControls(document);
    const diags = diagnoseSectionMappings('contacts', controls, {}, document);
    expect(diags.find((d) => d.fieldKey === 'province')?.status).toBe('mapped');

    // Apply section with allowOverwrite=false so existing mobile is protected
    const summary = await applySectionToDom(
      'contacts',
      {
        addressLine1: 'No. 42, Temple Road',
        residenceSince: '2019-06-01',
        province: 'Western',
        district: 'Colombo',
        divisionalSecretariat: 'Sri Jayawardenepura Kotte',
        gramaNiladhariDivision: '522B Gangodawila South',
        studentMobileNumber: '0779999999'
      },
      { allowOverwrite: false, root: document }
    );

    expect((document.getElementById('addr1') as HTMLInputElement).value).toBe('No. 42, Temple Road');
    expect((document.getElementById('resSince') as HTMLInputElement).value).toBe('2019-06-01');
    expect(provinceEl.value).toBe('WP');
    expect(districtEl.value).toBe('CO');
    expect(dsEl.value).toBe('KOT');
    expect(gnEl.value).toBe('522B');

    // Existing value was NOT overwritten
    expect((document.getElementById('existingMobile') as HTMLInputElement).value).toBe('0710000000');
    expect(
      summary.results.find((r) => r.fieldKey === 'studentMobileNumber')?.status
    ).toBe('skipped_existing_value');

    // Submit button was NEVER clicked
    expect(submitSpy).not.toHaveBeenCalled();
    expect(summary.filledCount).toBe(6);
  });

  it('refuses ambiguous select matches and supports manual selector overrides and checkbox/radio controls', async () => {
    document.body.innerHTML = `
      <form>
        <label for="school-meal-custom">Meal Benefit</label>
        <input id="school-meal-custom" type="checkbox" />

        <label for="income">Household Income Status</label>
        <select id="income">
          <option value="">Select</option>
          <option value="1">Income Low Group A</option>
          <option value="2">Income Low Group B</option>
        </select>

        <fieldset>
          <label for="gender-m">Male</label>
          <input id="gender-m" type="radio" name="gender" value="Male" />
          <label for="gender-f">Female</label>
          <input id="gender-f" type="radio" name="gender" value="Female" />
        </fieldset>
      </form>
    `;

    // Ambiguous option match must NOT guess
    const socioSummary = await applySectionToDom(
      'socioeconomic',
      {
        householdIncomeStatus: 'Income Low',
        schoolMealProgramme: true
      },
      {
        manualOverrides: { schoolMealProgramme: '#school-meal-custom' },
        root: document
      }
    );

    expect(
      socioSummary.results.find((r) => r.fieldKey === 'householdIncomeStatus')?.status
    ).toBe('ambiguous_option');
    expect((document.getElementById('income') as HTMLSelectElement).value).toBe('');

    // Manual selector override succeeded for checkbox
    expect((document.getElementById('school-meal-custom') as HTMLInputElement).checked).toBe(true);
    expect(
      socioSummary.results.find((r) => r.fieldKey === 'schoolMealProgramme')?.status
    ).toBe('filled_verified');

    // Radio button selection works
    const idSummary = await applySectionToDom(
      'identity',
      { gender: 'Female' },
      { root: document }
    );
    expect((document.getElementById('gender-f') as HTMLInputElement).checked).toBe(true);
    expect(idSummary.results.find((r) => r.fieldKey === 'gender')?.status).toBe('filled_verified');

    // Safety guard recognizes forbidden submission button labels
    expect(isForbiddenSubmissionLabel('Submit for Approval')).toBe(true);
    expect(isForbiddenSubmissionLabel('Save as Draft')).toBe(true);
    expect(isForbiddenSubmissionLabel('Next Section')).toBe(false);
  });
});
