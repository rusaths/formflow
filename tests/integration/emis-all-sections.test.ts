import { describe, expect, it, vi } from 'vitest';
import { applySectionToDom } from '../../apps/extension/src/content/fillers';
import { detectActiveEmisSection } from '../../apps/extension/src/content/detectors';

describe('Phase 8 All 5 EMIS Sections & Dependent Dropdowns', () => {
  it('fills Section 1 (Identity + Birth Province -> Birth District -> Birth DS), Section 3 (Guardians), Section 4 (Special Needs), and Section 5 (Socioeconomic) without auto-submitting', async () => {
    document.body.innerHTML = `
      <h2>1. Student Identity Information</h2>
      <form id="emis-all">
        <label for="fullName">Full Name</label>
        <input id="fullName" type="text" />

        <label for="dob">Date of Birth</label>
        <input id="dob" type="date" />

        <label for="gender-m">Male</label>
        <input id="gender-m" type="radio" name="gender" value="Male" />
        <label for="gender-f">Female</label>
        <input id="gender-f" type="radio" name="gender" value="Female" />

        <label for="bc-yes">Yes</label>
        <input id="bc-yes" type="radio" name="birthCertificateAvailable" value="yes" />
        <label for="bc-no">No</label>
        <input id="bc-no" type="radio" name="birthCertificateAvailable" value="no" />

        <label for="bProv">Birth Province</label>
        <select id="bProv">
          <option value="">Select</option>
          <option value="WP">Western</option>
        </select>

        <label for="bDist">Birth District</label>
        <select id="bDist">
          <option value="">Select</option>
        </select>

        <label for="bDs">Birth Divisional Secretariat</label>
        <select id="bDs">
          <option value="">Select</option>
        </select>

        <label for="g1Name">Guardian 1 Full Name</label>
        <input id="g1Name" type="text" />

        <label for="g1Nic">Guardian 1 NIC</label>
        <input id="g1Nic" type="text" />

        <label for="g1Primary">Primary Guardian</label>
        <input id="g1Primary" type="checkbox" />

        <label for="sen-yes">Yes</label>
        <input id="sen-yes" type="radio" name="specialEducationalNeeds" value="yes" />
        <label for="sen-no">No</label>
        <input id="sen-no" type="radio" name="specialEducationalNeeds" value="no" />

        <label for="senDetails">Disability / Condition / Support Needed</label>
        <textarea id="senDetails"></textarea>

        <label for="income">Household Income Status</label>
        <select id="income">
          <option value="">Select</option>
          <option value="low">Low Income</option>
          <option value="mid">Middle Income</option>
        </select>

        <label for="hhSize">Household Size</label>
        <input id="hhSize" type="text" />

        <label for="meal">School Meal Programme</label>
        <input id="meal" type="checkbox" />

        <button id="draft-btn" type="button">Save as Draft</button>
        <button id="submit-btn" type="submit">Submit for Approval</button>
      </form>
    `;

    const draftSpy = vi.fn();
    const submitSpy = vi.fn((e: Event) => e.preventDefault());
    document.getElementById('draft-btn')!.addEventListener('click', draftSpy);
    document.getElementById('submit-btn')!.addEventListener('click', submitSpy);

    const bProv = document.getElementById('bProv') as HTMLSelectElement;
    const bDist = document.getElementById('bDist') as HTMLSelectElement;
    const bDs = document.getElementById('bDs') as HTMLSelectElement;

    bProv.addEventListener('change', () => {
      setTimeout(() => {
        bDist.innerHTML = '<option value="">Select</option><option value="CO">Colombo</option>';
      }, 50);
    });
    bDist.addEventListener('change', () => {
      setTimeout(() => {
        bDs.innerHTML = '<option value="">Select</option><option value="TH">Thimbirigasyaya</option>';
      }, 50);
    });

    expect(detectActiveEmisSection(document)).toBe('identity');

    // Section 1: Identity + Birth Location Dependent Chain
    const s1 = await applySectionToDom(
      'identity',
      {
        fullName: 'K.S.T.D. GEHANSA',
        dateOfBirth: '2020-04-12',
        gender: 'Female',
        birthCertificateAvailable: true,
        birthProvince: 'Western',
        birthDistrict: 'Colombo',
        birthDivisionalSecretariat: 'Thimbirigasyaya'
      },
      { root: document }
    );
    expect(s1.filledCount).toBe(7);
    expect(bProv.value).toBe('WP');
    expect(bDist.value).toBe('CO');
    expect(bDs.value).toBe('TH');

    // Section 3: Guardians
    const s3 = await applySectionToDom(
      'guardians_siblings',
      {
        'guardian1.fullName': 'SUNIL PERERA',
        'guardian1.nicOrIdNumber': '841234567V',
        'guardian1.isPrimaryGuardian': true
      },
      { root: document }
    );
    expect(s3.filledCount).toBe(3);
    expect((document.getElementById('g1Name') as HTMLInputElement).value).toBe('SUNIL PERERA');
    expect((document.getElementById('g1Primary') as HTMLInputElement).checked).toBe(true);

    // Section 4: Special Needs
    const s4 = await applySectionToDom(
      'special_needs',
      {
        hasSpecialEducationalNeeds: true,
        conditionOrSupportDetails: 'Mild visual impairment — front-row seating'
      },
      { root: document }
    );
    expect(s4.filledCount).toBe(2);
    expect((document.getElementById('senDetails') as HTMLTextAreaElement).value).toBe(
      'Mild visual impairment — front-row seating'
    );

    // Section 5: Socioeconomic
    const s5 = await applySectionToDom(
      'socioeconomic',
      {
        householdIncomeStatus: 'Low Income',
        householdSize: '5',
        schoolMealProgramme: true
      },
      { root: document }
    );
    expect(s5.filledCount).toBe(3);
    expect((document.getElementById('income') as HTMLSelectElement).value).toBe('low');
    expect((document.getElementById('meal') as HTMLInputElement).checked).toBe(true);

    // Never clicks Save as Draft or Submit
    expect(draftSpy).not.toHaveBeenCalled();
    expect(submitSpy).not.toHaveBeenCalled();
  });
});
