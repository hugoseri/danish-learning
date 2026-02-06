import { useEffect, useMemo, useState } from "react";

const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

const LEVELS = [
  { id: "A1", label: "A1 (Begynder)" },
  { id: "A2", label: "A2 (Grundlæggende)" },
  { id: "B1", label: "B1 (Mellem)" },
  { id: "B2", label: "B2 (Øvet)" },
  { id: "C1", label: "C1 (Avanceret)" },
];

const LENGTHS = [
  { id: "short", label: "Kort", words: [80, 120], paragraphs: 2 },
  { id: "medium", label: "Medium", words: [140, 190], paragraphs: 3 },
  { id: "long", label: "Lang", words: [220, 280], paragraphs: 4 },
];

const DEFAULT_MODEL = "llama-3.1-8b-instant";

const countWords = (value) => value.trim().split(/\s+/).filter(Boolean).length;

const buildPrompt = ({ level, length, topic, style }) => {
  const lengthRule = `${length.words[0]}-${length.words[1]} ord`;
  const topicLine = topic.trim().length > 0 ? `Emne: ${topic.trim()}.` : "Emne: hverdagsliv i Danmark.";
  const styleLine = style.trim().length > 0 ? `Stil eller format: ${style.trim()}.` : "";

  return [
    "Du er en erfaren dansklærer.",
    `Skriv en læsetekst på dansk til CEFR-niveau ${level}.`,
    topicLine,
    styleLine,
    `Brug ${lengthRule}.`,
    `Skriv ${length.paragraphs} korte afsnit.`,
    "Undgå engelsk.",
    "Svar i præcis dette format:",
    "Titel: <kort titel>",
    "Tekst:",
    "<afsnit>\n\n<afsnit>...",
  ]
    .filter(Boolean)
    .join("\n");
};

const parseText = (raw) => {
  const cleaned = raw.trim();
  if (!cleaned) return { title: "Ny tekst", body: "" };

  const titleMatch = cleaned.match(/(?:Titel|Title)\s*:\s*(.+)/i);
  const bodyMatch = cleaned.match(/(?:Tekst|Text|Body)\s*:\s*([\s\S]+)/i);

  if (titleMatch && bodyMatch) {
    return {
      title: titleMatch[1].trim(),
      body: bodyMatch[1].trim(),
    };
  }

  const lines = cleaned.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  if (lines.length > 1 && lines[0].length <= 80) {
    return {
      title: lines[0],
      body: lines.slice(1).join("\n\n").trim(),
    };
  }

  return { title: "Ny tekst", body: cleaned };
};

async function requestGroq({ apiKey, model, prompt, temperature }) {
  const response = await fetch(GROQ_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "user",
          content: prompt,
        },
      ],
      temperature,
      max_tokens: 800,
    }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = data?.error?.message || `Request failed (${response.status})`;
    throw new Error(message);
  }

  return data?.choices?.[0]?.message?.content || "";
}

export default function App() {
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [level, setLevel] = useState("A2");
  const [lengthId, setLengthId] = useState("medium");
  const [topic, setTopic] = useState("");
  const [style, setStyle] = useState("");
  const [title, setTitle] = useState("Klar til at generere");
  const [text, setText] = useState(
    "Indsæt din API-nøgle og klik på \"Generer\" for at starte."
  );
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [autoPlay, setAutoPlay] = useState(true);
  const [temperature, setTemperature] = useState(0.6);

  const [voices, setVoices] = useState([]);
  const [selectedVoice, setSelectedVoice] = useState(null);
  const [rate, setRate] = useState(0.95);
  const [pitch, setPitch] = useState(1.0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const length = LENGTHS.find((item) => item.id === lengthId) || LENGTHS[1];

  const danishVoices = useMemo(
    () => voices.filter((voice) => voice.lang?.toLowerCase().startsWith("da")),
    [voices]
  );

  useEffect(() => {
    const loadVoices = () => {
      const available = window.speechSynthesis?.getVoices?.() || [];
      setVoices(available);
      if (!selectedVoice) {
        const preferred = available.find((voice) => voice.lang?.toLowerCase().startsWith("da"));
        setSelectedVoice(preferred || available[0] || null);
      }
    };

    loadVoices();
    window.speechSynthesis?.addEventListener("voiceschanged", loadVoices);

    return () => {
      window.speechSynthesis?.removeEventListener("voiceschanged", loadVoices);
    };
  }, [selectedVoice]);

  const stopSpeech = () => {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
    setIsPaused(false);
  };

  const speak = (overrideText) => {
    if (!window.speechSynthesis) return;
    const value = overrideText || text;
    if (!value.trim()) return;

    stopSpeech();

    const utterance = new SpeechSynthesisUtterance(value);
    utterance.lang = selectedVoice?.lang || "da-DK";
    utterance.rate = rate;
    utterance.pitch = pitch;
    if (selectedVoice) {
      utterance.voice = selectedVoice;
    }

    utterance.onend = () => {
      setIsSpeaking(false);
      setIsPaused(false);
    };
    utterance.onerror = () => {
      setIsSpeaking(false);
      setIsPaused(false);
    };

    window.speechSynthesis.speak(utterance);
    setIsSpeaking(true);
    setIsPaused(false);
  };

  const handlePlayPause = () => {
    if (!window.speechSynthesis) return;

    if (isSpeaking && !isPaused) {
      window.speechSynthesis.pause();
      setIsPaused(true);
      return;
    }

    if (isSpeaking && isPaused) {
      window.speechSynthesis.resume();
      setIsPaused(false);
      return;
    }

    speak();
  };

  const handleGenerate = async () => {
    setError("");

    if (!apiKey.trim()) {
      setError("Indsæt en gyldig Groq API-nøgle først.");
      return;
    }

    setLoading(true);
    stopSpeech();

    try {
      const prompt = buildPrompt({ level, length, topic, style });
      const output = await requestGroq({
        apiKey: apiKey.trim(),
        model: model.trim() || DEFAULT_MODEL,
        prompt,
        temperature,
      });

      const { title: nextTitle, body } = parseText(output);
      setTitle(nextTitle);
      setText(body);

      if (autoPlay) {
        speak(body);
      }
    } catch (err) {
      setError(err?.message || "Noget gik galt. Prøv igen.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!navigator.clipboard) return;
    await navigator.clipboard.writeText(`${title}\n\n${text}`);
  };

  return (
    <div className="app">
      <header className="hero">
        <div className="hero-copy">
          <p className="eyebrow">DANSK LÆS + LYT</p>
          <h1>Generér nye tekster til læse- og lytteøvelser.</h1>
          <p className="lead">
            Vælg niveau, sæt en længde, og lad modellen skrive en ny tekst hver gang.
            Afspil direkte i browseren.
          </p>
          <div className="pill-row">
            <span>Ingen backend</span>
            <span>CEFR-niveau</span>
            <span>Live generering</span>
          </div>
        </div>
        <div className="hero-card">
          <h3>API-nøgle</h3>
          <p className="muted">
            Nøglen gemmes ikke og forsvinder ved refresh. Brug kun en nøgle du vil dele i
            browseren.
          </p>
          <label className="field">
            <span>Groq API Key</span>
            <input
              type="password"
              placeholder="api-key..."
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Model</span>
            <input
              type="text"
              placeholder={DEFAULT_MODEL}
              value={model}
              onChange={(event) => setModel(event.target.value)}
            />
          </label>
          <button className="primary" onClick={handleGenerate} disabled={loading}>
            {loading ? "Genererer..." : "Generer tekst"}
          </button>
          {error && <p className="error">{error}</p>}
        </div>
      </header>

      <main className="layout">
        <section className="panel controls">
          <div className="section">
            <h2>Indstillinger</h2>
            <p className="muted">Finjustér sværhedsgrad og format.</p>
          </div>

          <div className="section">
            <span className="label">Niveau</span>
            <div className="chips">
              {LEVELS.map((item) => (
                <button
                  key={item.id}
                  className={`chip ${level === item.id ? "active" : ""}`}
                  onClick={() => setLevel(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="section">
            <span className="label">Længde</span>
            <div className="chips">
              {LENGTHS.map((item) => (
                <button
                  key={item.id}
                  className={`chip ${lengthId === item.id ? "active" : ""}`}
                  onClick={() => setLengthId(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <label className="field">
            <span>Emne</span>
            <input
              type="text"
              placeholder="fx hverdagen, rejse, arbejde"
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
            />
          </label>

          <label className="field">
            <span>Stil/format</span>
            <input
              type="text"
              placeholder="fx dialog, dagbog, reportage"
              value={style}
              onChange={(event) => setStyle(event.target.value)}
            />
          </label>

          <label className="field">
            <span>Kreativitet: {temperature.toFixed(2)}</span>
            <input
              type="range"
              min="0.2"
              max="1.0"
              step="0.05"
              value={temperature}
              onChange={(event) => setTemperature(Number(event.target.value))}
            />
          </label>

          <label className="toggle">
            <input
              type="checkbox"
              checked={autoPlay}
              onChange={(event) => setAutoPlay(event.target.checked)}
            />
            Afspil automatisk
          </label>

          <button className="ghost" onClick={handleGenerate} disabled={loading}>
            Ny variation
          </button>
        </section>

        <section className="panel output">
          <div className="output-header">
            <div>
              <p className="eyebrow">TEKST</p>
              <h2>{title}</h2>
            </div>
            <div className="meta">
              <span>Ord: {countWords(text)}</span>
              <span>Niveau: {level}</span>
            </div>
          </div>

          <div className="text-body">
            {text.split(/\n\n+/).map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>

          <div className="row">
            <button className="ghost" onClick={handleCopy}>
              Kopiér tekst
            </button>
            <button className="primary" onClick={handleGenerate} disabled={loading}>
              {loading ? "Arbejder..." : "Generér igen"}
            </button>
          </div>
        </section>

        <section className="panel audio">
          <div className="section">
            <p className="eyebrow">LYD</p>
            <h2>Lyt til teksten</h2>
            <p className="muted">
              Lyden laves med browserens indbyggede tekst-til-tale.
            </p>
          </div>

          <div className="row">
            <button className="primary" onClick={handlePlayPause}>
              {isSpeaking && !isPaused ? "Pause" : isPaused ? "Fortsæt" : "Afspil"}
            </button>
            <button className="ghost" onClick={stopSpeech}>
              Stop
            </button>
          </div>

          <label className="field">
            <span>Stemme</span>
            <select
              value={selectedVoice?.name || ""}
              onChange={(event) => {
                const next = voices.find((voice) => voice.name === event.target.value);
                setSelectedVoice(next || null);
              }}
            >
              {danishVoices.length === 0 && <option>Ingen dansk stemme fundet</option>}
              {danishVoices.map((voice) => (
                <option key={voice.name} value={voice.name}>
                  {voice.name} ({voice.lang})
                </option>
              ))}
              {danishVoices.length === 0 &&
                voices.map((voice) => (
                  <option key={voice.name} value={voice.name}>
                    {voice.name} ({voice.lang})
                  </option>
                ))}
            </select>
          </label>

          <label className="field">
            <span>Hastighed: {rate.toFixed(2)}</span>
            <input
              type="range"
              min="0.7"
              max="1.2"
              step="0.05"
              value={rate}
              onChange={(event) => setRate(Number(event.target.value))}
            />
          </label>

          <label className="field">
            <span>Tonehøjde: {pitch.toFixed(2)}</span>
            <input
              type="range"
              min="0.8"
              max="1.3"
              step="0.05"
              value={pitch}
              onChange={(event) => setPitch(Number(event.target.value))}
            />
          </label>

          <p className="note">
            Hvis du ikke ser en dansk stemme, skal du aktivere en dansk TTS-stemme i
            systemindstillingerne.
          </p>
        </section>
      </main>
    </div>
  );
}
