// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn(async () => ({ ok: true })) }));

vi.mock('../../lib/api', () => ({ useApi: () => apiMock }));
vi.mock('../../lib/hooks', () => ({
  useFetch: () => ({
    loading: false,
    error: null,
    data: {
      templates: [
        {
          name: 'payment_reminder',
          language: 'en_US',
          body: 'Hi {{1}}, just a reminder that your order {{2}} is awaiting payment. Reply here if you need help.',
          variables: 2,
        },
        {
          name: 'hello_world',
          language: 'en_US',
          body: 'Hello customer, welcome to our store. How can we help you today?',
          variables: 0,
        },
      ],
    },
  }),
}));

const { default: TemplateModal } = await import('./TemplateModal');

afterEach(() => {
  apiMock.mockClear();
  document.body.innerHTML = '';
});

describe('TemplateModal', () => {
  it('loads templates, previews filled variables and sends the chosen template', async () => {
    const onDone = vi.fn();
    render(<TemplateModal conversationId="v1" onClose={() => {}} onDone={onDone} />);

    const select = screen.getByLabelText('Template');
    expect(select.value).toBe('payment_reminder|en_US');

    expect(
      screen.getByText(
        'Hi {{1}}, just a reminder that your order {{2}} is awaiting payment. Reply here if you need help.'
      )
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Variable {{1}}'), { target: { value: 'Ada' } });
    fireEvent.change(screen.getByLabelText('Variable {{2}}'), { target: { value: 'CLS-1' } });
    expect(
      screen.getByText(
        'Hi Ada, just a reminder that your order CLS-1 is awaiting payment. Reply here if you need help.'
      )
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Send template' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(apiMock).toHaveBeenCalledWith('/conversations/v1/template', {
      method: 'POST',
      body: {
        name: 'payment_reminder',
        language: 'en_US',
        bodyParams: ['Ada', 'CLS-1'],
        body: 'Hi Ada, just a reminder that your order CLS-1 is awaiting payment. Reply here if you need help.',
      },
    });
  });

  it('switching template resets the variable inputs', () => {
    render(<TemplateModal conversationId="v1" onClose={() => {}} onDone={() => {}} />);
    const select = screen.getByLabelText('Template');
    fireEvent.change(select, { target: { value: 'hello_world|en_US' } });
    expect(screen.queryByLabelText('Variable {{1}}')).toBeNull();
    expect(screen.getByText('Hello customer, welcome to our store. How can we help you today?')).toBeTruthy();
  });
});
