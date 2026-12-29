# Homework Saathi

Helps a parent guide their child's English-medium homework, in the parent's own language.

Many parents in India are more at home in Kannada, Hindi or Tamil than in English, but their children study in English-medium schools. Homework Saathi lets the parent:
- photograph the page and hear what it asks, in their language;
- check the child's handwritten answers;
- ask questions by voice in any mix of languages;
- learn the English school words themselves.

It guides the parent and never just hands over the answers.

Built for the Sarvam AI Year-End Hackathon, track **Learn a New Skill**: the skill is the parent learning to teach. Powered by Sarvam AI. This is a hackathon project, not a Sarvam AI product.

## Demo

- **Try it live:** https://saathi.100-59-236-227.sslip.io
- **Demo clip (16 s):** [docs/saathi-checkpoint2.mp4](docs/saathi-checkpoint2.mp4). A photo of a diary page becomes dated reminders and a Kannada voice summary. The waiting part is sped up and the clip says so; the real run took 14 s.
- **Demo video (2 min):** https://youtu.be/KBPbV56IPA0. The app recorded on 29 Dec; the Kannada voice is the app's real output.
- **Teaser video (33 s):** https://x.com/ankithbuilds/status/2136493610837381199. The Kannada voice is the app's real output (Bulbul v4).

## What it does

| Feature | What the parent sees |
|---|---|
| Snap and understand | Photo of a page. A 3-line summary in their language, read aloud, plus one question to ask the child using things at home. |
| Page in my language | The whole page in their language, with numbers, blanks and question numbers kept. English terms are kept in brackets, e.g. ಅಂಶ (numerator). |
| Check answers | Photo of the child's handwriting. Each answer is marked right, wrong or unsure. A hint for each wrong one never gives the answer away. Below a confidence line the app says "please check this one yourself". It is checked against the explained page it belongs to (matched by its words), never a different one. |
| Ask by voice | Hold the mic and ask, e.g. "ee fraction andre enu?". A spoken answer comes back, about that page. From home, ask about any schoolwork or pick a recent page: no page is guessed. Typing in English letters works too. |
| School words | Each English term in the parent's script with its meaning. Tap to hear it. |
| First open | A short welcome in their language: pick the language (10 Indian languages or English), what the child calls you (Amma, Appa, Ajji...), each child's name, class and board, the subjects they find hard, and where the data goes. Edit it any time from "Your profile", or delete everything on the phone. |
| Kannada- or Hindi-medium pages | A page written in an Indian language is read again by Sarvam Vision in that language (read as English, a Kannada page came back garbled: "ಸಸ್ಯಗಳು" as "ಸನ್ಸ್ಗರು"; read as Kannada, word for word). The page translation then starts from that language, or is skipped when it is already yours. |
| Pitched at the class | Each explanation is pitched at the child's class from the profile. |
| No settings | The app picks the language from the parent's first words. |
| Interface in your language | The app's own labels follow the language too (10 languages), translated once with Sarvam Translate by `eval/make-i18n.mjs`. |
| Diary and week | Pages and checks saved by subject, with a day streak. |
| Weak spots | Mistakes grouped by concept ("half of a number"). One tap gives 3 fresh practice questions, and the child's answers are checked. |
| Now you teach it | The parent explains the page in their own words, as if teaching the child, by voice or typing. Saathi shows which key points they explained, partly explained, left out or got wrong, and speaks one coaching tip. Progress shows on the home screen. |
| Word bank quiz | "What does *denominator* mean?" The parent answers in their own language, by voice or typing. |
| This week in 1 minute | A spoken summary in their language, made only from the diary, plus two things to ask the child this week (a weak spot first, then a topic), in their language and English. |
| Teacher's note | Say what the school diary or teacher said ("fractions test on 5 Jan, bring chart paper tomorrow"). Saathi writes it down as dated reminders, says it back, and links a test to the diary pages to revise. Dates are only what the parent said. |
| Snap the school diary | Or take a photo of the teacher's diary entry or a school notice. Saathi reads it (even handwriting), adds the tests, things to bring and homework to the same reminders, and tells you in your language what the note says, including fees or holidays. "5th Jan" written on 26 Dec becomes 5 Jan next year; "by Friday" becomes that Friday. |
| Write to the teacher | Say a message for the class teacher in your language ("she had fever yesterday, homework tomorrow"). Saathi writes a short, polite English note for the diary, then reads back what that English says, in your language, so you know before you send it. Copy it or send it on WhatsApp. The note says only what you said; if Prism thinks it adds anything, it warns you. |
| Share with family | One tap sends the explanation (topic, key points, school words, the question for the child) to WhatsApp or any app, so the other parent or a grandparent can help too. On phones that allow it, the voice explanation goes along as an audio file. |
| Works like an app | Add Saathi to the home screen (PWA). The diary and the app open even without internet; explanations and checks still need a connection. |
| Amma explains in English | With spoken consent, the child hears the page explained in English in the parent's own voice. Off by default, and the voice can be deleted any time. |

## Which Sarvam product does what

| Step | Sarvam product | Model or endpoint |
|---|---|---|
| Read the page and the child's handwriting | Sarvam Vision | `sarvam-vision-v1`, `/doc-ai/v1/job/parse` (`content_type` printed or handwritten) |
| Sort the photo (textbook, worksheet, answer sheet, other) | Sarvam Vision | `/doc-ai/v1/job/classify` |
| Explain, pair answers with questions, write hints, make practice questions, write the weekly summary | Sarvam 105B | `sarvam-105b`, `/v2/chat/completions` with strict JSON schemas |
| Talk with the parent about the page | Sarvam 105B Conversations | `sarvam-105b-conversations` |
| "Now you teach it": key points of the page, coaching tip | Sarvam 105B | `sarvam-105b`, strict JSON schema (key points cached per page) |
| "Now you teach it": did the parent cover each point, say anything incorrect, cover it completely? | Sarvam Prism | three `noul` questions per key point, one call |
| Right, wrong or unsure for each answer, with a probability | Sarvam Prism | `sarvam-prism`, `/v2/systemone`, `choice` |
| "Does this hint give the answer away?" and "Are these two answer keys the same?" | Sarvam Prism | `noul` questions |
| Hear the parent (mixed Kannada and English) | Saaras v4 | `saaras:v4`, `mode=codemix`, the page's words as `keyterms` |
| Live captions: the parent sees their words while they speak | Saaras v4 realtime | WebSocket `speech-to-text-realtime`, 16 kHz PCM relayed by our server (the key never reaches the browser); on Ask, Teach it back, Teacher's note and Write to the teacher |
| Speak every reply in 11 languages | Bulbul v4 | `bulbul:v4-flash` |
| Whole page in the parent's language | Sarvam document translation | `/translate/document/jobs` (ACADEMIC genre, style guidelines) |
| Hints in the parent's language | Sarvam Translate | `sarvam-translate:v1` |
| Detect the language of typed text | Language ID | `/text-lid` |
| Roman-typed Kannada or Hindi to native script | Transliteration | `/transliterate` |
| Teacher's note: spoken note to clean text and dated items (tests, things to bring, homework) | Sarvam Dictate | `/v2/dictate` with `output_rules` (JSON) |
| Teacher's note: which diary pages a noted test is about | Token Factory embeddings | `embeddinggemma-2`, `/v2/embeddings`, query and document task prefixes |
| Snap the school diary: read the diary photo | Sarvam Vision (Document AI) | `/doc-ai/v1/job/parse`, `content_type: mixed` |
| Snap the school diary: dated items + what it says, aloud | Sarvam 105B + Bulbul v4 | strict JSON schema; the next 7 days are named in the prompt; past dates move to the next year in code |
| Write to the teacher: spoken message to a polite English diary note | Saaras v4 + Sarvam 105B | `codemix` transcript; 105B writes only the message, the greeting and sign-off are fixed text |
| Write to the teacher: "does the note add anything the parent did not say?" | Sarvam Prism | one `noul` question |
| Write to the teacher: what the English note really says, in the parent's language | Mayura / Sarvam Translate + Bulbul v4 | `/translate` of the English, then spoken |
| The parent's own voice | Instant voice cloning | `/voices/create`, `/voices/clone` |
| Prove a cloned clip is marked as AI-made | Watermark detection | `/voices/watermark/detect` |

## Guard rails (each one was added after a live run went wrong)

- **Never hand over answers.** After every hint and every voice reply, Prism is asked whether it states a homework answer. If it does, 105B rewrites it once. A hint that still leaks is dropped. Live, this caught "the answer is 3".
- **Hints must lead the right way.** The hint writer sees the correct answer privately, then Prism checks that following the hint would get the child to it. Live, this caught "3 cups or 5 cups: which holds more?" offered for "which is bigger, 1/3 or 1/5?", which points to the wrong answer. A plain-text backstop also rejects hints like "1/3 is larger than 1/5".
- **Answer keys are checked twice.** 105B writes an answer key, and a second, independent 105B pass with more reasoning solves each question again. Where the two passes word an answer differently, Prism decides whether they mean the same thing. If they still disagree, the item is marked "unsure" in checks and dropped from practice. Live, this caught "half of 8 = 5".
- **The parent hears their own language.** The spoken explanation must be at least 40 characters with at least half its letters in the language's own script (English school words inside the sentence are fine). If not, 105B tries once more, then Sarvam Translate turns the English into the parent's language. Live, a full run of all 10 languages found Telugu explained in English and Marathi with an empty text; the next run passed 10 of 10 (Marathi on its second try), and the Translate fallback turned an English explanation into Telugu in 1.8 s. Results: `eval/languages/RESULTS.md`.
- **Amounts and short forms are said right.** Before Bulbul speaks, `src/speech.js` rewrites what it misread when we played its audio back into Saaras: Kannada amounts ending in round tens lost the tens (₹1,250 was heard as 1,200, ₹12,450 as 12,400), so their hundreds and tens are written in words; ₹125.50 is said as 125 rupees 50 paise in the parent's language; "Ch. 3, pp. 45-47, Q. 2(a), Fri." become "Chapter 3, pages 45 to 47, Question 2 a, Friday". After the fix all 6 test lines came back right. The text on screen is never changed.
- **Unsure is honest.** Below 0.75 Prism confidence, the parent is asked to look at the answer themselves.
- **Rows must match the page.** If 105B returns question rows that don't match the handwriting it read, they are retried. Live, this caught rows copied from the prompt's own examples.
- **No silence goes to speech-to-text.** The mic level is measured while recording. Live, Saaras returned one of our keyterms from a silent clip.
- **No made-up numbers in the weekly summary.** Every number must come from the diary, or the text is rejected, retried, or replaced by a plain template.
- **The two questions come from the week too.** Each must name a weak spot or topic from the diary, end as a real question and carry no number that isn't in the diary; otherwise fixed questions about the weak spot and a different topic are translated instead.
- **Voice only with consent.** The parent reads a consent sentence aloud, and Saaras must hear its key words before any voice is created. We keep our own consent record because the API has no consent field. "Delete my voice" removes both the voice and the record.
- **The key stays on the server.** The browser never sees it.

### "Now you teach it", live check (26 Dec, 3 typed Kannada explanations of the fractions page)
- A complete explanation: 3 of 3 points explained.
- The numerator explained, the denominator only hinted at: 2 explained, 1 "partly".
- Numerator and denominator swapped: both marked "wrong", the unmentioned point "not yet", and "something untrue" flagged.

Two earlier designs failed on these same 3 cases, which is why each point now gets three separate yes/no questions:
- one 4-way choice marked the swapped explanation "covered";
- one "correct and complete?" question called an incomplete point "wrong".

## Measured so far (25 Dec: small samples, full eval pending)

| What | Result | Sample |
|---|---|---|
| Vision parse of a printed worksheet | Text exact | 1 page |
| Vision classify | Worksheet, confidence 1.0 | 1 page |
| Photo to Kannada voice | 7.5–9.8 s | 3 runs |
| Prism verdicts on a 6-item answer sheet (2 wrong) | 6 of 6 correct every run | 9 runs. **The sheet uses a handwriting font, not real handwriting.** |
| Answer check time | 3.7–7.5 s | 7 runs |
| Ask by voice or text, question to spoken reply | 3.2–6.6 s; one typed follow-up took 13 s | 9 runs |
| Saaras on a mixed Kannada–English question | Word for word | 1 clip, spoken by Bulbul, not a person |
| Live captions (27 Dec) | First words 1.3 s after speech starts; final Kannada-script text 0.16 s after let-go | 1 clip (4.7 s), relayed through our server; same clip in headless Chrome: first words at 1.5 s |
| Whole-page translation | 18–21 s | 2 runs |
| Word quiz judgements | 4 of 4 correct | 4 answers |
| Teacher's note (Dictate + JSON + Bulbul reply) | 6.7 s Kannada note: both items and both dates right; 2.9–3.7 s | 2 runs, spoken by Bulbul, not a person |
| Write to the teacher: faithfulness check | 4 real Kannada/English messages: Prism "adds something?" 0.03 to 0.09 (none flagged). A planted note with a reason the parent never said ("doctor appointment"): 0.98, flagged | 26 Dec, typed input, 1 run each |
| Write to the teacher: time | 2.3 to 3.2 s for note + check + Kannada read-back (typed input) | 26 Dec, 2 runs |
| Snap the school diary | 1 diary photo (6 lines, **a handwriting font, not real handwriting**): Vision read every line right (3.1–3.4 s); 5 of 5 items found; all 3 dates right after the fix (the first run put "5th Jan" in 2026 and left "by Friday" undated); 7.4–9.9 s to voice | 26 Dec, 3 runs |
| Noted test to the right diary page (embeddings) | Right page ranked first for 5 of 5 notes | 5 notes x 8 page topics. Question-level meaning does not separate (numerator vs denominator scored 0.93), so embeddings are used only for topics |

### Eval 1: synthetic set (`eval/synthetic`, run with `node eval/run.mjs`)

The set has 8 printed worksheets (Maths, EVS, English) and 8 answer sheets with 40 answers. **The answers are written in 4 handwriting fonts with planted mistakes. This is not real children's handwriting.**

| Measure | Result |
|---|---|
| OCR word recall, printed worksheets | 100% (234 of 234 words) |
| Wrong answers caught | **8 of 8** |
| Right answers marked wrong (false alarms) | **0 of 30** |
| Right answers confirmed | 27 of 30 |
| Right answers sent to the parent as "unsure" | 3 of 30: two handwritten 7s read as "?", one "400" vs "hundreds" key mismatch |
| Crossed-out answers sent to the parent | 1 of 2. Vision read through the other strike-through and judged "55" as written. |
| Wrong answers that got a guiding hint | 8 of 8 |
| Time per sheet | median 4.9 s (2.9–9.8 s) |

This took four runs (the numbers above are from run 4). Each run found something we then fixed:
- thousands commas in answer keys;
- open questions like "name one source of water";
- solver replies with missing rows.

The first run's file is kept as `eval/synthetic/RESULTS-run1.md`.

### Eval 2: real NCERT pages (`eval/ocr.mjs`)

The set is 15 pages from 3 NCERT Class 4 books, from ncert.nic.in. They are not in this repo because the pages say "not to be republished". `eval/ncert/pdfpages.swift` renders them.

Each page is read twice by Sarvam Vision:
- the clean page;
- a phone-style photo of it (tilted 2.5°, shadowed edges, grain, lower contrast, JPEG).

The ground truth is the PDF's own text layer.

| Measure | Clean page | Phone-style photo |
|---|---|---|
| Unique-word recall | 99.6% | 99.6% |
| Median read time (photo also sorted by Classify, in parallel) | 4.1 s | 8.4 s |

Photo sorting: 12 pages as textbook and 3 exercise pages as worksheet. Full table: `eval/ncert/OCR-RESULTS.md`.

**Planned eval:**
- 50 NCERT pages and 20 real handwritten answer sheets;
- OCR accuracy on print and on handwriting;
- answer-check accuracy against an answer key, and how often "unsure" was right to be unsure;
- explanation correctness, checked by a Kannada-speaking teacher;
- time from photo to voice.

## Run it

Node 20 or later. No dependencies.

```bash
echo "SARVAM_API_KEY=your-key" > .env      # or ../.env.local
npm start                                  # http://localhost:5180
npm test                                   # 60 tests, no key needed
```

`npm test` runs the real app against `test/fake-sarvam.js`, a local stand-in that answers in the shapes shown in Sarvam's public docs. It needs no key and spends no credits.

Results are cached by photo hash, so the same photo never costs credits twice. A rough cost per homework session is about ₹2.5.

## Privacy

- **Photos** are sent to Sarvam for reading and are not stored by the app. Only text results are kept.
- **The diary** lives in the parent's own browser.
- **There are no accounts and no children's data** beyond the homework text.
- **The cloned voice** exists only after spoken consent and can be deleted from the lesson screen.

## Limits

- **Answer checks are only as good as the handwriting reading.** Messy handwriting goes to "unsure" rather than a guess.
- **Drawings** ("shade 3/4") are not judged; the parent is asked to look.
- **English → Kannada transliteration** dropped syllables in our tests (numerator → ನ್ಯೂಮರರ್). School-word spellings come from 105B instead, and transliteration is used only for Roman-typed Indic text.
- **Voice cloning** is a Sarvam beta feature.

## Credits

Built on Sarvam AI's public APIs. The motifs, gradients and emblems in the interface are © Sarvam AI and are used to match its design language; this is not an official Sarvam product.

MIT licence.
