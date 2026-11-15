export function FormAlert({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="border-l-2 border-clay-500 bg-clay-500/[0.07] px-3.5 py-3 text-[11px] leading-5 text-ink-800"
    >
      {message}
    </div>
  );
}
