# How FinMotion Works (Plain-English Guide)

Think of this project like a tiny, automated **TV newsroom** that turns a single question or idea into a 25-second vertical video.

Instead of trying to make one giant AI prompt do everything at once (which usually leads to messy results), the app passes your idea down a **7-step assembly line**, where each worker has one clear job and saves their work in a folder before handing off to the next step.

---

## The Assembly Line at a Glance

```mermaid
flowchart TD
    A["1. Your Idea<br/>You type a topic & target length (25s)"] --> B["2. Fact Finder (Gemini)<br/>Looks up facts & saves web links (optional)"]
    B --> C["3. Scriptwriter (Gemini)<br/>Writes ~65 spoken words (~25s out loud)"]
    C --> D["4. Visual Director (Gemini)<br/>Picks 1 graphic card per sentence"]
    D --> E["5. Voice Actor (ElevenLabs)<br/>Records the MP3 + word stopwatch times"]
    E --> F["6. Timing Matcher (Your Code)<br/>Lines up every card & subtitle to the voice"]
    F --> G["7. Video Renderer (Remotion)<br/>Draws 30 frames/sec, adds audio & checks MP4"]
```

---

## Step-by-Step: What Actually Happens (Using Your "Exit Liquidity" Video)

### Step 1: Taking Your Order (`src/cli.ts` & `src/pipeline/run.ts`)
- **What happens:** You give the app a topic like *"What does exit liquidity actually mean?"*
- **Why it matters:** Before calling any paid AI service, the app checks that your settings make sense (for example, making sure the video length is between 10 and 60 seconds). Then it creates a brand-new folder for this specific run inside `runs/` (like `runs/run-61f2696d.../`) so every piece of work is saved neatly on your computer.

### Step 2: Looking Up Facts (`research.json` & `sources.json`)
- **What happens:** If web research is turned on, Gemini searches Google first to gather real numbers and dates, and saves the website links in `sources.json`. If you pass `--no-research`, it skips Google Search and uses Gemini's built-in finance knowledge.

### Step 3: Writing the Voiceover Script (`narration.txt` & `segments.json`)
- **What happens:** Gemini writes a short, punchy 4-to-5 sentence script.
- **How it hits 25 seconds:** We measured your ElevenLabs voice and found it speaks roughly **2.7 words per second**. So for a 25-second video, the app asks Gemini for **54 to 77 words** (aiming right around 66 words). If Gemini writes too much or too little, the app asks it to trim or expand before moving on.
- **Why numbers are spelled out:** Gemini writes *"fifteen percent"* instead of *"15%"* in the script so the AI voice reads it smoothly like a human host.
- **Numbering the sentences:** Your code then splits the script into numbered sentences (`s1`, `s2`, `s3`...) and numbered words, saving that map in `segments.json`.

### Step 4: Choosing the Visual Cards (`storyboard.json`)
- **What happens:** Now a second Gemini prompt acts like a **TV graphics director**. It reads your finished sentences and picks **one visual layout per sentence** from 6 built-in templates:
  1. **Big Headline (`headline_hook`):** Bold title card for hooks and takeaways (*"EXIT LIQUIDITY — The Sucker Trade"*).
  2. **Big Number (`stat_callout`):** Huge rolling number counter with an up/down badge (*"100% Holding the Bag"*).
  3. **Bar Chart (`bar_chart`):** Horizontal bars comparing 2 to 5 companies or numbers.
  4. **Trend Line (`line_trend`):** Line graph over time with a pop-up label on the key year.
  5. **Side-by-Side Comparison (`comparison`):** Two cards contrasting two sides (*"Every Buyer"* vs. *"Needs Seller"*).
  6. **Step-by-Step Flow (`process_flow`):** 2 to 4 connected boxes showing cause and effect (*"Early Entry → Massive Gains → Cash Out"*).
- **The "Pop" Word (`wordIndex`):** For every sentence, Gemini also picks which word is the star moment. When the narrator eventually speaks that word, the chart or badge will light up!
- **Quality check:** Your code checks that Gemini didn't pick the same boring layout three times in a row, and that all text fits cleanly on a phone screen.

### Step 5: Recording the Voice + Stopwatch (`voiceover.mp3` & `alignment.json`)
- **What happens:** The app sends `narration.txt` to **ElevenLabs**.
- **The secret sauce:** ElevenLabs doesn't just send back an `voiceover.mp3` audio file—it also sends back a **stopwatch sheet** (`alignment.json`) listing the exact fraction of a second every single character and word was spoken!
- **Money saver:** The app saves a backup of that recording in `runs/.speech/`. If you ever re-render the video in higher quality or change colors, it reuses the saved audio for free instead of charging your ElevenLabs account again.

### Step 6: Syncing Visuals to the Voice (`timeline.json`)
- **What happens:** Because video plays at **30 pictures (frames) per second**, your code (`src/pipeline/lesson.ts`) uses the ElevenLabs stopwatch sheet to calculate exact frame numbers:
  - If sentence 2 starts at `6.3` seconds → `6.3 × 30` = **Frame 189** (that's when Card 2 appears).
  - If the highlight word is spoken at `8.23` seconds → `8.23 × 30` = **Frame 247** (that's when the highlight badge pops!).
  - It also groups words into 4-word subtitle chunks at the bottom of the screen and marks which word should light up yellow on each frame.
- **Why the video never gets out of sync:** Instead of guessing how long the narrator will talk, **the voice recording decides the length of every scene and the whole video** (plus a half-second pause at the end so it doesn't cut off abruptly).

### Step 7: Drawing the Video & Double-Checking It (`final.mp4`)
- **What happens:** **Remotion** (`src/ExplainerVideo.tsx`) opens an invisible Chrome browser behind the scenes, draws all 751 frames one by one (sliding cards in, counting numbers up, drawing chart lines, and lighting up subtitles), and combines them with `voiceover.mp3` into an MP4 video.
- **Final safety check (`src/pipeline/media.ts`):** Before handing you the file, the app runs a quick check on the finished MP4 to confirm:
  1. The size is right (`1080×1920` for `final`, `540×960` for `draft`).
  2. Every single frame is there.
  3. The audio track actually has sound (not accidentally muted or cut short).
- Once it passes, your finished video appears at `out/generated-final.mp4`!

---

## Plain-English Map of Your Code Files

| File | What It Does in Plain Words |
| --- | --- |
| `src/cli.ts` | Reads the command you type in the terminal (`generate`, `resume`, or `render`). |
| `src/pipeline/run.ts` | The **project manager**—runs Steps 1 through 7 in order and saves progress after each step so nothing is lost if something stops halfway. |
| `src/pipeline/providers.ts` | The **messenger**—talks to Gemini (for research, script, and visual choices) and ElevenLabs (for the voiceover). |
| `src/pipeline/lesson.ts` | The **rulebook & calculator**—checks that scripts and charts follow the rules, and converts voice timestamps into 30-frames-per-second numbers. |
| `src/ExplainerVideo.tsx` | The **stage layout**—places the top progress bar, the middle graphic card, and the bottom subtitles so they never overlap on a phone screen. |
| `src/scenes/Charts.tsx` | Draws the **number & data cards** (Big Number counter, Bar Chart, and Trend Line). |
| `src/scenes/Layouts.tsx` | Draws the **concept cards** (Headline card, Comparison cards, and Step-by-Step Flowchart). |
| `src/scenes/theme.ts` | Holds the **color palettes** (`dark` Bloomberg-style dark blue and `light` newspaper cream). |
| `src/pipeline/media.ts` | Turns the animations + MP3 into the final `.mp4` file and checks that the video and sound work. |
