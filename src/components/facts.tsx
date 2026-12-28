/** A list of names and values. */
export function Facts({
  rows,
}: {
  rows: readonly (readonly [name: string, value: string])[];
}) {
  return (
    <dl class="facts">
      {rows.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
