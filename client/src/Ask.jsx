import { useRef, useState } from 'react';
import { api } from './api.js';

const EXAMPLES = ['Who is the top scorer?', 'What is the score?', 'Who is the best bowler?'];

// voice works where the browser supports it; typing always works
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

// why the browser stopped listening, in plain words
const VOICE_HELP = {
  'not-allowed': 'The microphone is blocked. Allow it in your browser’s site settings.',
  'no-speech': 'No speech was heard. Check your microphone and speak right after tapping.',
  'audio-capture': 'No microphone was found.',
  network: 'This browser can’t reach its speech service. Try Google Chrome, or type.',
  'service-not-allowed': 'Turn on dictation for this browser, or type your question.',
};

export default function Ask({ auth, onExpired }) {
  const [question, setQuestion] = useState('');
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const stopListening = useRef(null);

  function listen() {
    window.speechSynthesis?.cancel(); // don't listen while the last answer is being read out
    const recognition = new Recognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = true; // show the words while the fan speaks
    let heard = '';
    let problem = '';
    let done = false;

    // runs once, even if the browser never says it has stopped listening
    function finish() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      recognition.onresult = recognition.onerror = recognition.onend = null;
      recognition.abort(); // releases the microphone for the next question
      stopListening.current = null;
      setListening(false);
      if (heard) return ask(heard, true);
      setReply(`${VOICE_HELP[problem] ?? 'Didn’t catch that. Try again or type your question.'}${problem ? ` (${problem})` : ''}`);
    }
    const timer = setTimeout(finish, 8000);

    recognition.onresult = (event) => {
      heard = event.results[0][0].transcript;
      setQuestion(heard);
      if (event.results[0].isFinal) finish();
    };
    recognition.onerror = (event) => { problem = event.error; finish(); };
    recognition.onend = finish;

    stopListening.current = finish;
    setQuestion('');
    setReply('');
    setListening(true);
    try {
      recognition.start();
    } catch {
      problem = 'could-not-start';
      finish();
    }
  }

  async function ask(text, spoken = false) {
    if (!text.trim()) return;
    setQuestion(text);
    setBusy(true);
    setReply('');
    try {
      const { answer } = await api('/api/matches/demo/ask', { token: auth.token, body: { question: text } });
      setReply(answer);
      // a spoken question gets a spoken answer
      if (spoken && window.speechSynthesis) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(answer));
      }
    } catch (err) {
      if (err.status === 401) onExpired();
      else setReply(err.message);
    }
    setBusy(false);
  }

  return (
    <section aria-labelledby="ask">
      <h2 id="ask">Ask the match</h2>
      {auth ? (
        <>
          <div className="examples">
            {EXAMPLES.map((text) => (
              <button key={text} type="button" className="link" disabled={busy} onClick={() => ask(text)}>{text}</button>
            ))}
          </div>
          <form className="send" onSubmit={(e) => { e.preventDefault(); ask(question); }}>
            <label className="sr-only" htmlFor="question">Your question</label>
            <input id="question" value={question} maxLength="200" placeholder="Ask about this match"
              onChange={(e) => setQuestion(e.target.value)} />
            <button disabled={busy}>Ask</button>
          </form>
          {Recognition && (
            <button type="button" className="voice" disabled={busy}
              onClick={() => (listening ? stopListening.current?.() : listen())}>
              {listening ? 'Listening… tap to stop' : '🎤 Ask by voice'}
            </button>
          )}
          <p className="answer" role="status">{busy ? 'Checking the scorebook…' : reply}</p>
        </>
      ) : <p>Log in above to ask questions.</p>}
    </section>
  );
}
