import { useEffect, useState } from "react";
import { convert, SERVINGS, type Line } from "./recipe.ts";

const EXAMPLE = `Pour la pâte :
250 g de farine
3 œufs
50 cl de lait
1 pincée de sel
2 cuillères à soupe de sucre
30 g de beurre fondu

Pour servir :
1/2 citron
Confiture au choix`;

function useStored<T extends string | number>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
      return typeof saved === typeof initial ? (saved as T) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* stockage plein ou bloqué : l'app marche quand même */ }
  }, [key, value]);
  return [value, setValue] as const;
}

function Stepper({ id, label, value, onChange }: { id: string; label: string; value: number; onChange: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const set = (n: number) => onChange(Math.min(100, Math.max(1, Math.round(n))));
  return (
    <div className="stepper">
      <label htmlFor={id}>{label}</label>
      <div>
        <button type="button" aria-label={`${label} : une personne de moins`} disabled={value <= 1} onClick={() => set(value - 1)}>−</button>
        <input
          id={id} inputMode="numeric" value={draft ?? value}
          onFocus={(e) => e.target.select()}
          onBlur={() => setDraft(null)}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "").slice(0, 3);
            setDraft(digits);
            if (Number(digits) > 0) set(Number(digits));
          }}
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            setDraft(null);
            set(value + (e.key === "ArrowUp" ? 1 : -1));
          }}
        />
        <button type="button" aria-label={`${label} : une personne de plus`} disabled={value >= 100} onClick={() => set(value + 1)}>+</button>
      </div>
    </div>
  );
}

const persons = (n: number) => `${n} ${n > 1 ? "personnes" : "personne"}`;
const plain = (line: Line) => (line.kind === "titre" ? `\n${line.text} :` : line.kind === "libre" ? line.text : line.before + line.amount + line.after);

export function App() {
  const [text, setText] = useStored("recette.texte", "");
  const [from, setFrom] = useStored("recette.base", 4);
  const [to, setTo] = useStored("recette.pour", 4);
  const [status, setStatus] = useState("");
  const lines = convert(text, to / from);

  const write = (next: string) => {
    setText(next);
    setStatus("");
    const found = next.match(SERVINGS);
    const n = Number(found?.[1] ?? found?.[2]);
    if (n > 0 && n <= 100) setFrom(n);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Pour ${persons(to)}\n${lines.map(plain).join("\n")}`);
      setStatus("Liste copiée.");
    } catch {
      setStatus("Copie impossible. Sélectionnez la liste à la main.");
    }
  };

  return (
    <main>
      <header>
        <h1>Convertisseur de recettes</h1>
        <p>Collez vos ingrédients, dites combien vous serez à table.</p>
      </header>

      <section className="source" aria-label="Votre recette">
        <div className="heading">
          <label htmlFor="recette">Ingrédients, un par ligne</label>
          {text && <button type="button" className="link" onClick={() => write("")}>Effacer</button>}
        </div>
        <textarea id="recette" rows={9} value={text} placeholder={"250 g de farine\n3 œufs\n50 cl de lait"} onChange={(e) => write(e.target.value)} />
        {!text && <button type="button" className="link" onClick={() => write(EXAMPLE)}>Essayer avec une pâte à crêpes</button>}
        <div className="counts">
          <Stepper id="base" label="La recette est pour" value={from} onChange={setFrom} />
          <Stepper id="pour" label="Je cuisine pour" value={to} onChange={setTo} />
        </div>
      </section>

      <section className="card" aria-labelledby="resultat">
        <h2 id="resultat">Pour {persons(to)}</h2>
        {lines.length === 0 ? (
          <p className="empty">Vos quantités adaptées apparaîtront ici.</p>
        ) : (
          <>
            {lines.every((l) => l.kind !== "dose") && <p className="warning" role="alert">Aucune quantité trouvée. Écrivez par exemple « 200 g de riz » ou « 2 œufs ».</p>}
            <ul>
              {lines.map((line, i) =>
                line.kind === "titre" ? <li key={i} className="title">{line.text}</li>
                : line.kind === "libre" ? <li key={i} className="free">{line.text}</li>
                : (
                  <li key={i}>
                    {line.before}<strong>{line.amount}</strong>{line.after}
                    {line.note && <small>{line.note}</small>}
                  </li>
                ))}
            </ul>
            <div className="actions">
              <button type="button" className="copy" onClick={copy}>Copier la liste</button>
              <button type="button" className="print" onClick={() => window.print()}>Imprimer</button>
            </div>
          </>
        )}
        <p className="status" role="status">{status}</p>
      </section>
    </main>
  );
}
