import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import App from './App';

describe('NEXTGEN Electronics Studio IDE Shell', () => {
  it('renders the Welcome Dashboard and navigates to the New Project Wizard', async () => {
    render(<App />);
    expect(await screen.findByText('NEXTGEN Electronics Studio')).toBeInTheDocument();

    const newProjectLink = screen.getByRole('link', { name: /New Project/i });
    fireEvent.click(newProjectLink);

    expect(await screen.findByText('New Electronics Project Wizard')).toBeInTheDocument();
    expect(screen.getByText('Arduino Uno R3 (ATmega328P)')).toBeInTheDocument();

    const updateBtn = screen.getByRole('button', { name: /Update/i });
    fireEvent.click(updateBtn);
    expect(await screen.findByRole('status')).toBeInTheDocument();
  });
});
