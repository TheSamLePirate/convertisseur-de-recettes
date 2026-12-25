import { useEffect, useState, type FormEvent } from "react";

interface Task { id: string; text: string; done: boolean }

function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => JSON.parse(localStorage.getItem(key) ?? "null") ?? initial);
  useEffect(() => localStorage.setItem(key, JSON.stringify(value)), [key, value]);
  return [value, setValue] as const;
}

export function App() {
  const [tasks, setTasks] = useStored<Task[]>("taches", []);
  const [text, setText] = useState("");
  const left = tasks.filter((t) => !t.done).length;

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setTasks([{ id: crypto.randomUUID(), text: text.trim(), done: false }, ...tasks]);
    setText("");
  };

  return (
    <main>
      <h1>{"Convertisseur de recettes"}</h1>
      <p className="soft">{tasks.length === 0 ? "Ajoutez une première ligne." : left === 0 ? "Tout est fait." : `Il en reste ${left}.`}</p>
      <form onSubmit={add}>
        <input aria-label="Nouvelle ligne" placeholder="À faire…" value={text} onChange={(e) => setText(e.target.value)} />
        <button>Ajouter</button>
      </form>
      <ul>
        {tasks.map((task) => (
          <li key={task.id}>
            <label>
              <input type="checkbox" checked={task.done} onChange={() => setTasks(tasks.map((t) => (t.id === task.id ? { ...t, done: !t.done } : t)))} />
              <span>{task.text}</span>
            </label>
            <button className="quiet" aria-label={`Supprimer ${task.text}`} onClick={() => setTasks(tasks.filter((t) => t.id !== task.id))}>Supprimer</button>
          </li>
        ))}
      </ul>
    </main>
  );
}
