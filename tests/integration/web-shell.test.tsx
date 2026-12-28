import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { App } from '../../apps/web/src/App';

describe('FormFlow web application foundation', () => {
  it('renders the desktop dashboard layout and navigation links', () => {
    render(<App />);
    expect(screen.getByText('Admission Operations Overview')).toBeInTheDocument();
    expect(screen.getByText('Student Records')).toBeInTheDocument();
    expect(screen.getByText('Batch Management')).toBeInTheDocument();
    expect(screen.getByText('https://sis.emis.moe.gov.lk/')).toBeInTheDocument();
  });
});
