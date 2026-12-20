initializeLogoGame();

/** Load game data and connect the quiz screens, timer, and controls. */
async function initializeLogoGame() {
  const container = document.getElementById("game-container");
  /** Find a game element by its HTML ID. */
  const getById = id => document.getElementById(id);
  const duration = 120;
  let game;
  let current = 0;
  let correct = [];
  let remaining = duration;
  let deadline = 0;
  let interval;
  let playing = false;

  /** Remove case, punctuation, and numeric prefixes for answer matching. */
  function normalizeAnswer(answer) {
    return answer.normalize("NFKC").toLowerCase()
      .replace(/\b(?:number|no)\.?\s*(?=\d)/g, "")
      .replace(/[^a-z0-9]/g, "");
  }

  /** Resolve a Contentful asset URL and reject non-HTTP image sources. */
  function assetUrl(asset) {
    const value = asset?.fields?.file?.url;
    if (typeof value !== "string" || !value.trim()) {
      throw new Error("Each logo needs resolved full and blinded image assets.");
    }
    const url = new URL(value, window.location.href);
    if (!["https:", "http:"].includes(url.protocol)) {
      throw new Error("Logo assets must use HTTP or HTTPS URLs.");
    }
    return url.href;
  }

  /** Convert a game object or collection into the quiz's internal data shape. */
  function readGame(response) {
    // console.log(response);
    const fields = (response.items ? response.items[0] : response);
    const id = response.id;
    // if (!fields || !Array.isArray(fields.logos) || fields.logos.length !== 4) {
    //   throw new Error("The game response must contain exactly four resolved logo entries.");
    // }
    // console.log(fields)
    // if (typeof fields.gameTheme !== "string" || !fields.gameTheme.trim() ||
    //     typeof fields.gameDate !== "string") {
    //   throw new Error("The game response needs gameTheme and gameDate.");
    // }
    const date = fields.gameDate;
    const successMessage = fields.successMessage ?? null;
    // const parsedDate = new Date(`${date}T00:00:00Z`);
    // if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsedDate.getTime()) ||
    //     parsedDate.toISOString().slice(0, 10) !== date) {
    //   throw new Error("The game date must be a valid ISO date.");
    // }
    // Resolve each logo's images and normalize its canonical name and aliases.
    const logos = fields.logos.map(entry => {
      const logo = entry?.fields;
      // if (typeof logo?.golfClubName !== "string" || !logo.golfClubName.trim()) {
      //   throw new Error("Each resolved logo entry needs golfClubName.");
      // }
      // match partial answers
      const aliases = logo.alternativeAnswers ?? [];
      // if (!Array.isArray(aliases) || aliases.some(answer =>
      //   typeof answer !== "string" || !normalizeAnswer(answer))) {
      //   throw new Error("acceptedAnswers must be an array of nonempty answer strings.");
      // }
      const answers = [logo.golfClubName, ...aliases].map(normalizeAnswer);
      // if (answers.some(answer => !answer)) {
      //   throw new Error("Each golf club name must contain letters or numbers.");
      // }
      return {
        name: logo.golfClubName,
        full: assetUrl(logo.golfClubLogo),
        blinded: assetUrl(logo.golfClubLogoBlinded),
        answers: answers
      };
    });

    return {
      id,
      date,
      theme: fields.gameTheme,
      logos,
      successMessage
    };
  }

  /** Format remaining seconds as an M:SS clock display. */
  function formatTime(seconds) {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }

  /** Refresh the countdown from its deadline and finish when time expires. */
  function updateClock() {
    if (!playing) return;
    // Use a deadline so background-tab throttling cannot extend the quiz.
    remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    getById("game-clock").textContent = formatTime(remaining);
    if (remaining === 0) finish();
  }

  /** Rebuild question controls with current, unanswered, and correct states. */
  function renderProgress() {
    getById("game-progress").replaceChildren();
    // Create a question control; correctly answered questions cannot be revisited.
    correct.forEach((answered, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `progress-circle${answered ? " is-correct" : index === current ? " is-current" : ""}`;
      button.setAttribute("aria-label", `Logo ${index + 1}: ${answered ? "correct" : index === current ? "current" : "unanswered"}`);
      if (index === current) button.setAttribute("aria-current", "step");
      button.disabled = answered;
      // Revisit an unanswered question only if time still remains.
      button.addEventListener("click", () => {
        updateClock();
        if (!playing) return;
        current = index;
        showQuestion();
      });
      getById("game-progress").append(button);
    });
  }

  /** Display the current blinded logo, clear the answer, and focus the input. */
  function showQuestion() {
    // getById("question-label").textContent = `Logo ${current + 1} of ${game.logos.length}`;
    getById("answer-input").value = "";
    getById("logo-error").hidden = true;
    getById("question-logo").hidden = false;
    getById("question-logo").src = game.logos[current].blinded;
    renderProgress();
    getById("answer-input").focus();
    // scroll the input into view on mobile devices
    getById("answer-input").scrollIntoView({ behavior: "smooth", block: "start", inline: "nearest" });
    // body should also scroll down because keybaord on mobile covers input
    document.body.scrollIntoView({ behavior: "smooth", block: "end", inline: "nearest" });
  }

  /** Cycle to the next unanswered logo, or finish when all answers are correct. */
  function nextQuestion() {
    for (let offset = 1; offset <= correct.length; offset++) {
      const next = (current + offset) % correct.length;
      if (!correct[next]) {
        current = next;
        showQuestion();
        return;
      }
    }
    finish();
  }

  // Return a success message based on the score.
  function getSuccessMessage(score, total) {
    if (game.successMessage) {
      if (score === total) return game.successMessage;
    }

    // dumbest if statements of all time by AI lol
    if (score === total) return "OPEN UP SOME GRAPE: YOU WIN!";
    // if (score === total - 1) return "HIT THE RANGE: 3 out of 4";
    // if (score === total - 2) return "BACK TO THE CLUBHOUSE: 2 out of 4";
    // if (score === total - 3) return "PRACTICE ROUND: 1 out of 4";
    // if (score === 0) return "0 out of 4";

    return `${score} out of ${total}`;
  }


  // record score to gtm and contentful
  async function recordScore(score = "0") {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event: 'game_completed',
      score: Number(score),
      date: game.date
    });
    const entryId = game.id;

    // show loading spinner
    getById("game-status").textContent = "Recording score...";
    getById("game-status").hidden = false;
    getById("result-screen").hidden = true;


    try {
      const response = await fetch('/record-score', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id: entryId, score }),
      });

      // fetch() doesn't throw on HTTP 4xx/5xx errors, so check response.ok
      if (!response.ok) {
        throw new Error(`HTTP error! Status: ${response.status}`);
      }

      const data = await response.json();
      console.log(data);

      getById("game-status").textContent = "Loading game...";
      getById("game-status").hidden = true;
      getById("result-screen").hidden = false;
      
      return data;
    } catch (error) {
      console.error('Request failed:', error);
      throw error;
    }
  }

  /** Show and select the results text when automatic sharing is unavailable. */
  function revealShareText(message) {
    getById("share-status").textContent = message;
    getById("share-label").hidden = false;
    getById("share-text").hidden = false;
    getById("share-text").focus();
    getById("share-text").select();
  }

  /** Stop the timer and reveal the score, connection, and full-logo recap. */
  async function finish() {
    if (!playing) return;
    playing = false;
    getById("previous-game").hidden = false;
    getById("next-game").hidden = false;
    getById("game-date").style.width = "auto";
    getById("game-date").style.textAlign = "center";
    clearInterval(interval);
    getById("play-screen").hidden = true;
    getById("result-screen").hidden = false;
    const score = correct.filter(Boolean).length;

    // record score
    const scoreData = await recordScore(score);

    // extrapolate success messages into function with message changing based on score
    getById("result-title").textContent = getSuccessMessage(score, correct.length);
    getById("result-time").textContent = `${formatTime(remaining)}`;
    getById("game-connection").textContent = game.theme;
    getById("game-average").textContent = scoreData.average;
    getById("game-recap").replaceChildren();

    // Build each recap item in the original question order.
    game.logos.forEach((logo, index) => {
      const item = document.createElement("li");
      const image = document.createElement("img");
      image.alt = `${logo.name} full logo`;
      image.src = logo.full;
      // Keep the answer visible and report a missing full-logo image.
      image.addEventListener("error", () => {
        image.hidden = true;
        const error = document.createElement("p");
        error.textContent = `Full logo unavailable for ${logo.name}.`;
        item.append(error);
      }, { once: true });

      const label = document.createElement("p");
      const marker = document.createElement("p");
      marker.textContent = correct[index] ? "\u{1f7e9}" : "\u{1f7e5}";
      marker.setAttribute("aria-label", correct[index] ? "Correct: " : "Incorrect: ");
      label.append(`${logo.name} `, marker);
      item.append(image, label);
      getById("game-recap").append(item);
    });
    getById("result-title").focus();
  }

  // Start a fresh two-minute countdown and display the first question.
  getById("start-button").addEventListener("click", () => {
    if (playing || !game) return;
    // Begin with every logo unanswered.
    correct = game.logos.map(() => false);
    remaining = duration;
    current = 0;
    deadline = Date.now() + duration * 1000;
    playing = true;
    getById("result-screen").hidden = true;
    getById("previous-game").hidden = true;
    getById("next-game").hidden = true;
    getById("game-date").style.width = "100%";
    getById("game-date").style.textAlign = "center";
    getById("start-screen").hidden = true;
    getById("play-screen").hidden = false;
    updateClock();
    showQuestion();
    interval = setInterval(updateClock, 250);
  });

  // Match answers as the user types and advance without requiring submission.
  getById("answer-input").addEventListener("input", event => {
    updateClock();
    if (!playing) return;
    const answer = normalizeAnswer(event.target.value);

    if (game.logos[current].answers.includes(answer)) {
      correct[current] = true;
      getById("answer-status").textContent = `Logo ${current + 1} correct.`;
      nextQuestion();
    }
  });

  // Leave the current logo unanswered and cycle to another while time remains.
  getById("skip-button").addEventListener("click", () => {
    updateClock();
    if (playing) nextQuestion();
  });

  // End the quiz immediately with no time remaining.
  getById("give-up-button").addEventListener("click", () => {
    if (!playing) return;
    remaining = 0;
    getById("game-clock").textContent = "0:00";
    finish();
  });

  // Recheck the deadline when the tab's visibility changes.
  document.addEventListener("visibilitychange", updateClock);
  // Report a missing blinded logo without preventing skip or revisit actions.
  getById("question-logo").addEventListener("error", () => {
    getById("question-logo").hidden = true;
    getById("logo-error").textContent = "This logo could not be loaded. You can skip it and return later.";
    getById("logo-error").hidden = false;
  });

  // Share the dated score, question results, and time, with a manual-copy fallback.
  getById("share-button").addEventListener("click", async () => {
    const score = correct.filter(Boolean).length;
    const text = [
      `Golf Logo Game - ${game.date}`,
      ``,
      `${score}/${correct.length} correct`,
      // Preserve question order and use plain emoji for broad sharing support.
      correct.map(answer => answer ? "🟩" : "🟥").join(""),
      `Time remaining: ${formatTime(remaining)}`,
      ``,
      `Can you beat me?`,
      `https://funnelpin.com/golf-logo-game`
    ].join("\n");
    getById("share-text").value = text;
    getById("share-status").textContent = "";
    try {
      if (navigator.share) {
        await navigator.share({ text });
        getById("share-status").textContent = "Results shared.";
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        getById("share-status").textContent = "Results copied to clipboard.";
      } else {
        revealShareText("Automatic sharing is unavailable. Copy your results below.");
      }
    } catch (error) {
      if (error.name === "AbortError") {
        getById("share-status").textContent = "Sharing cancelled.";
      } else {
        console.error("Could not share game results:", error);
        revealShareText("Could not share automatically. Copy your results below.");
      }
    }
  });


  // next and previous game function
  async function changeGame(id, date, previous = false) {
    const result = await fetch(`${container.dataset.gameUrl}?id=${id}&date=${date}&previous=${previous}`);
    const response = await result.json();
    game = readGame(response);
    getById("game-date").dateTime = game.date;
    getById("game-date").textContent = new Date(game.date).toLocaleDateString(undefined, {
      year: "numeric", month: "long", day: "numeric", timeZone: "UTC"
    });
    getById("game-status").hidden = true;
    getById("start-screen").hidden = false;
    getById("result-screen").hidden = true;
  }


  // next and previous game navigation to URL /golf-logo-game/YYYY-MM-DD
  // get URL to naviate to from data-attr-previous-game-id and data-next-game-id
  getById("previous-game").addEventListener("click", async () => {
    // const previousDate = new Date(game.date);
    // previousDate.setDate(previousDate.getDate() - 1);
    const previousGameDate = getById("previous-game").dataset.previousGameDate;
    if (previousGameDate) {
      window.location.href = `/golf-logo-game/${previousGameDate}`;
    } else {
      // get late
    }
  });

  getById("next-game").addEventListener("click", async () => {
    const nextGameDate = getById("next-game").dataset.nextGameDate;
    if (nextGameDate) {
      window.location.href = `/golf-logo-game/${nextGameDate}`;
    }
  });


  try {
    // if body[data-game-date] exists, use it to fetch the specific game
    const gameDate = document.body.dataset.gameDate || '';
    const result = await fetch(`${container.dataset.gameUrl}?date=${gameDate}`);
    const response = await result.json();
    game = readGame(response);
    getById("game-date").dateTime = game.date;
    getById("game-date").textContent = new Date(game.date).toLocaleDateString(undefined, {
      year: "numeric", month: "long", day: "numeric", timeZone: "UTC"
    });
    getById("game-status").hidden = true;
    getById("start-screen").hidden = false;

  } catch (error) {
    console.error("Could not load logo game:", error);
    getById("game-status").textContent = `Unable to load the game. ${error.message}`;
    getById("game-status").setAttribute("role", "alert");
  } finally {
    container.setAttribute("aria-busy", "false");
  }
}