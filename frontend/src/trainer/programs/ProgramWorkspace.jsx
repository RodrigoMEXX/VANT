export default function ProgramWorkspace({ title, actions, children }) {
  return <main className="tr-program-editor">
    <header className="tr-program-heading">
      <div><p className="trainer-eyebrow">Constructor de programa</p><h1>{title}</h1></div>
      <div className="tr-program-actions">{actions}</div>
    </header>
    {children}
  </main>
}
