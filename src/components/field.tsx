import type { ComponentProps, ReactNode } from "react";
import { Checkbox } from "xila-web-interface/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "xila-web-interface/ui/field";
import { Input } from "xila-web-interface/ui/input";

/** A label, an input with the same `id`, and the rule for its value. */
export function Labelled({
  id,
  label,
  rule,
  children,
}: {
  id: string;
  label: string;
  rule?: string | undefined;
  children: ReactNode;
}) {
  return (
    <Field className="field">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children}
      {rule && <FieldDescription id={`${id}-rule`}>{rule}</FieldDescription>}
    </Field>
  );
}

/**
 * An input whose value stays in the browser, and not in the state of the page
 * (decision record 0010). `Field.Root` and `Form` of Base UI would copy it into
 * their state, so do not put a password in one of them.
 */
export function TextField({
  id,
  label,
  rule,
  ...properties
}: {
  id: string;
  label: string;
  rule?: string;
} & Pick<ComponentProps<"input">, "type" | "defaultValue" | "autoComplete">) {
  return (
    <Labelled id={id} label={label} rule={rule}>
      <Input
        id={id}
        name={id}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        required
        aria-describedby={rule && `${id}-rule`}
        {...properties}
      />
    </Labelled>
  );
}

export function CheckField({
  label,
  onChange,
}: {
  label: string;
  onChange: (isChecked: boolean) => void;
}) {
  return (
    <label className="condition">
      <Checkbox onCheckedChange={onChange} />
      <span>{label}</span>
    </label>
  );
}

export function valueOf({ elements }: HTMLFormElement, name: string): string {
  const input = elements.namedItem(name);
  return input instanceof HTMLInputElement || input instanceof HTMLSelectElement
    ? input.value
    : "";
}

export function emptyPasswords(form: HTMLFormElement): void {
  for (const input of form.querySelectorAll("input"))
    if (input.type === "password") input.value = "";
}

/** Reads a password one time: it is not in the page after that. */
export function takePassword(form: HTMLFormElement, name: string): string {
  const password = valueOf(form, name);
  emptyPasswords(form);
  return password;
}
