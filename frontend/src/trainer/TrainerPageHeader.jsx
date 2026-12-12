export default function TrainerPageHeader({ title, context, status, actions, className = '' }) {
  return <header className={`trainer-heading ${className}`.trim()}>
    <div className="trainer-heading-copy">
      {context && <p className="trainer-heading-context">{context}</p>}
      <h1>{title}</h1>
      {status}
    </div>
    {actions && <div className="trainer-heading-actions">{actions}</div>}
  </header>
}
