import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../../apps/web/src/App';

describe('Phase 2 Web Dashboard & Batch workflows', () => {
  it('allows creating a batch and loading a local-dev fixture student record', async () => {
    window.history.pushState({}, '', '/');
    render(<App />);

    // Load synthetic local-dev fixture on Dashboard
    const fixtureBtn = await screen.findByRole('button', { name: /Load Dev Fixture/i });
    fireEvent.click(fixtureBtn);

    await waitFor(() => {
      expect(screen.getByText('Loaded synthetic local-dev test fixture')).toBeInTheDocument();
    });

    // Navigate to Student Records and verify the student appears
    fireEvent.click(screen.getByRole('link', { name: 'Student Records' }));
    await waitFor(() => {
      expect(
        screen.getByText('KARIYAWASAM SINGAPPULI THANTHREEGE DEWMI GEHANSA')
      ).toBeInTheDocument();
    });

    // Navigate to Batch Management and create a new batch
    fireEvent.click(screen.getByRole('link', { name: 'Batch Management' }));
    const batchInput = await screen.findByPlaceholderText(/New batch name/i);
    fireEvent.change(batchInput, { target: { value: '2026 Grade 02 Transfer Batch' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Batch/i }));

    await waitFor(() => {
      expect(screen.getByText('2026 Grade 02 Transfer Batch')).toBeInTheDocument();
    });
  });
});
