/** An input whose value stays in the browser, and not in the state of the page. */
export function Field({
  id,
  label,
  value = "",
  type = "text",
  autocomplete = "off",
  required = true,
  rule,
}: {
  id: string;
  label: string;
  /** The first value. */
  value?: string;
  rule?: string;
  type?: "text" | "password";
  autocomplete?: "off" | "new-password";
  required?: boolean;
}) {
  const properties = {
    id,
    name: id,
    autocomplete,
    autocapitalize: "none",
    spellcheck: false,
    required,
    ...(rule && { "aria-describedby": `${id}-rule` }),
  } as const;
  return (
    <div class="field">
      <label for={id}>{label}</label>
      {type === "password" ? (
        <input type="password" {...properties} />
      ) : (
        <input defaultValue={value} {...properties} />
      )}
      {rule && (
        <p id={`${id}-rule`} class="small dim">
          {rule}
        </p>
      )}
    </div>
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
