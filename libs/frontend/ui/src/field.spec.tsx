import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { Checkbox } from './choice';
import { Field, FieldGroup } from './field';
import { Input } from './input';
import { Select } from './select';

it('names the control and describes it by hint and error', () => {
  render(
    <Field label="Email" hint="Work address" error="Not an email" required>
      <Input />
    </Field>,
  );
  const input = screen.getByRole('textbox', { name: 'Email' });
  expect(input).toHaveAccessibleDescription('Work address Not an email');
  expect(input).toBeInvalid();
  expect(input).toBeRequired();
});

it('leaves a valid control unmarked and keeps a description of its own', () => {
  render(
    <>
      <p id="counter">3 of 10</p>
      <Field label="Name" hint="Shown to others">
        <Input aria-describedby="counter" />
      </Field>
    </>,
  );
  const input = screen.getByRole('textbox', { name: 'Name' });
  expect(input).not.toHaveAttribute('aria-invalid');
  expect(input).toHaveAccessibleDescription('3 of 10 Shown to others');
});

it('toggles a checkbox by its label inside a described group', async () => {
  const onChange = vi.fn();
  render(
    <FieldGroup label="Roles" error="Pick one">
      <Field label="Support" layout="inline">
        <Checkbox onCheckedChange={onChange} />
      </Field>
    </FieldGroup>,
  );
  expect(screen.getByRole('group', { name: 'Roles' })).toHaveAccessibleDescription('Pick one');
  await userEvent.click(screen.getByText('Support'));
  expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
  expect(screen.getByRole('checkbox', { name: 'Support' })).toBeChecked();
});

function StatusSelect({ onChange }: { onChange: (value: string) => void }) {
  const [value, setValue] = useState<'all' | 'active' | 'blocked'>();
  return (
    <Field label="Status" error="Required">
      <Select
        value={value}
        placeholder="Choose"
        options={[
          { value: 'all', label: 'All' },
          { value: 'active', label: 'Active', disabled: true },
          { value: 'blocked', label: 'Blocked' },
        ]}
        onValueChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    </Field>
  );
}

it('picks a select option with the keyboard and returns the focus', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(<StatusSelect onChange={onChange} />);
  const trigger = screen.getByRole('combobox', { name: 'Status' });
  expect(trigger).toBeInvalid();
  expect(trigger).toHaveTextContent('Choose');

  await user.tab();
  expect(trigger).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('option', { name: 'All' })).toBeVisible();
  // Skips the disabled option.
  await user.keyboard('{ArrowDown}{Enter}');

  expect(onChange).toHaveBeenCalledExactlyOnceWith('blocked');
  expect(trigger).toHaveTextContent('Blocked');
  expect(trigger).toHaveFocus();
});
