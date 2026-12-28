import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../../apps/web/src/App';

describe('Phase 5 Student Review System', () => {
  it('supports confidence indicators, field correction with reset-to-OCR, exclusive primary guardian, and section confirmation statuses', async () => {
    window.history.pushState({}, '', '/');
    render(<App />);

    // Load dev fixture and open the student review workspace
    const fixtureBtn = await screen.findByRole('button', { name: /Load Dev Fixture/i });
    fireEvent.click(fixtureBtn);

    fireEvent.click(screen.getByRole('link', { name: 'Student Records' }));
    const studentLink = await screen.findByText(
      'KARIYAWASAM SINGAPPULI THANTHREEGE DEWMI GEHANSA'
    );
    fireEvent.click(studentLink);

    // Review workspace displays progress bar & section status tabs
    await waitFor(() => {
      expect(screen.getByText(/sections ready or applied/i)).toBeInTheDocument();
    });

    // Confidence indicator shown for Birth Certificate Number ("needs_review")
    expect(screen.getAllByText('Needs review').length).toBeGreaterThanOrEqual(1);

    // Confirm Section 1 Ready (dev fixture has all required identity fields populated)
    const confirmBtn = screen.getByRole('button', { name: /Confirm Section Ready/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.getByText(/1 \/ 5/)).toBeInTheDocument();
    });

    // Toggle "Needs Review Only" filter and confirm UI responds
    const filterBtn = screen.getByRole('button', { name: /Needs Review Only/i });
    fireEvent.click(filterBtn);
    expect(screen.getByRole('button', { name: /Showing Review Only/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Showing Review Only/i }));

    // Edit Full Name and verify Reset button appears
    const fullNameInput = screen.getByDisplayValue(
      'KARIYAWASAM SINGAPPULI THANTHREEGE DEWMI GEHANSA'
    );
    fireEvent.change(fullNameInput, { target: { value: 'DEWMI GEHANSA CORRECTED' } });
    expect(screen.getByDisplayValue('DEWMI GEHANSA CORRECTED')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Reset/i }).length).toBeGreaterThanOrEqual(1);

    // Switch to Guardian & Siblings and confirm exclusive Primary Guardian radios exist
    fireEvent.click(screen.getByRole('button', { name: /Guardian & Siblings/i }));
    const primaryRadios = screen.getAllByLabelText(/Primary Guardian \(Select ONE\)/i);
    expect(primaryRadios).toHaveLength(2);
    expect(primaryRadios[0]).toBeChecked();
    expect(primaryRadios[1]).not.toBeChecked();

    fireEvent.click(primaryRadios[1]!);
    expect(primaryRadios[0]).not.toBeChecked();
    expect(primaryRadios[1]).toBeChecked();
  });
});
