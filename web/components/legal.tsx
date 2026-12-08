export function Sections({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      {items.map(([title, body]) => (
        <section key={title} className="space-y-2">
          <h2 className="text-lg font-semibold">{title}</h2>
          <div className="space-y-2 text-muted-foreground">{body}</div>
        </section>
      ))}
    </div>
  );
}
