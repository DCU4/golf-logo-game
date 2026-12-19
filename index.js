'use strict';
const express = require('express');
const app = express();
const cors = require('cors');
const fs = require("fs");
const contentful = require('contentful');
let credentials;
if (fs.existsSync('./credentials.json')) {
  credentials = require('./credentials.json');
}
const SPACE_ID = process.env.SPACE_ID ? process.env.SPACE_ID : credentials.SPACE_ID;
const ACCESS_TOKEN = process.env.ACCESS_TOKEN ? process.env.ACCESS_TOKEN : credentials.ACCESS_TOKEN;
const CONTENTFUL_MANAGEMENT_TOKEN = process.env.CONTENTFUL_MANAGEMENT_TOKEN ? process.env.CONTENTFUL_MANAGEMENT_TOKEN : credentials.CONTENTFUL_MANAGEMENT_TOKEN;

const client = contentful.createClient({
  space: SPACE_ID,
  accessToken: ACCESS_TOKEN
});

const contentfulMgmt = require('contentful-management');
const managementClient = contentfulMgmt.createClient({
  accessToken: CONTENTFUL_MANAGEMENT_TOKEN,
});


app.use(express.static(__dirname + '/views')); // html
app.use(express.static(__dirname + '/public')); // js, css, images
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cors());
app.set('view engine', 'ejs');


async function getAllGames() {
  const entries = await client.getEntries({
    content_type: 'game',
    order: '-fields.gameDate',
  });
  return entries.items
}

// Fetch the most recent game based on the game date, ordered descending.
async function getMostRecentGame() {
  const recentEntries = await client.getEntries({
    content_type: 'game',
    order: '-fields.gameDate',
    limit: 1
  });
  return recentEntries.items;
}

// function to query for previous or next game
async function getNextGame(id, gameDate, previous = false) {
  const order = previous ? '-fields.gameDate' : 'fields.gameDate';
  // console.log(`Fetching next game with id: ${id}, gameDate: ${gameDate}, previous: ${previous}`);
  const entries = await client.getEntries({
    content_type: 'game',
    'fields.gameDate[gte]': previous ? undefined : gameDate,
    'fields.gameDate[lte]': previous ? gameDate : undefined,
    order: order,
    limit: 1,
    'sys.id[ne]': id
  });
  return entries.items;
}

async function getGameByDate(gameDate) {
  const entries = await client.getEntries({
    content_type: 'game',
    'fields.gameDate': gameDate,
    limit: 1
  });
  return entries.items;
}

async function getCustomEntries(entry = '', value = '', id = '') {
  let values = '';
  if (value != '') {
    const splitValues = value.split(', ');
    values = 'fields.' + splitValues.join(',fields.');
  }
  const entries = await client.getEntries({ content_type: entry, select: values, 'sys.id': id })
  return entries.items
}



async function recordScore(entryId, newScore) {
  const space = await managementClient.getSpace(SPACE_ID);
  const environment = await space.getEnvironment('master');
  const entry = await environment.getEntry(entryId);

  const current = entry.fields.scoreData?.['en-US'] || { totalScore: 0, count: 0 };
  const totalScore = current.totalScore + newScore;
  const count = current.count + 1;
  const average = Math.round((totalScore / count) * 10) / 10;

  entry.fields.scoreData = {
    'en-US': { totalScore, count, average },
  };

  const savedEntry = await entry.update();
  await savedEntry.publish();


  return { totalScore, count, average };
}


async function getAverageScoreByEntry(entryId) {
  const entry = await client.getEntry(entryId);
  const data = entry.fields.scoreData;

  // Guard against division by zero before anyone has played
  if (!data || !data.count) {
    return 0.0;
  }

  const rawAverage = data.totalScore / data.count; // 36 / 4 = 9

  // Round to 1 decimal place (e.g., 8.7)
  return Math.round(rawAverage * 10) / 10;
}


function normalizeGameDate(dateStr) {
  // const dateStr = '2026-12-20';
  const [year, month, day] = dateStr.split('-').map(Number);

  // Month is 0-indexed in JS Date (11 = December)
  const date = new Date(year, month - 1, day);

  const formatted = date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  //
  return formatted;
}


// might be needed later if more users
// async function recordScoreWithRetry(entryId, newScore, maxRetries = 5) {
//   const space = await managementClient.getSpace(process.env.CONTENTFUL_SPACE_ID);
//   const environment = await space.getEnvironment('master');

//   for (let attempt = 1; attempt <= maxRetries; attempt++) {
//     try {
//       // 1. Always fetch the freshest version on each attempt
//       const entry = await environment.getEntry(entryId);
//       const current = entry.fields.scoreData?.['en-US'] || { totalScore: 0, count: 0 };

//       const totalScore = current.totalScore + newScore;
//       const count = current.count + 1;
//       const average = Math.round((totalScore / count) * 10) / 10;

//       // 2. Attempt to update with this entry's sys.version
//       entry.fields.scoreData = {
//         'en-US': { totalScore, count, average },
//       };

//       const updatedEntry = await entry.update();
//       await updatedEntry.publish();
//       return { totalScore, count, average }; // Success
//     } catch (error) {
//       // Check for Contentful's 409 VersionMismatch error
//       const isConflict = error.name === 'VersionMismatch' || error.status === 409;

//       if (isConflict && attempt < maxRetries) {
//         // Exponential backoff + jitter (e.g., 100ms, 200ms, 400ms...)
//         const delay = 100 * Math.pow(2, attempt - 1) + Math.random() * 50;
//         await new Promise((resolve) => setTimeout(resolve, delay));
//         continue;
//       }
//       throw error;
//     }
//   }
// }



app.get('/', async (req, res) => {
  // redirect to the most recent game
  const mostRecentGame = await getMostRecentGame();
  const mostRecentGameDate = mostRecentGame.length > 0 ? mostRecentGame[0].fields.gameDate : '';
  res.redirect(`/golf-logo-game/${mostRecentGameDate}`);
});

app.get('/golf-logo-game', async (req, res) => {
  // redirect to the most recent game
  const mostRecentGame = await getMostRecentGame();
  const mostRecentGameDate = mostRecentGame.length > 0 ? mostRecentGame[0].fields.gameDate : '';
  res.redirect(`/golf-logo-game/${mostRecentGameDate}`);
});

app.get('/api/game', async (req, res) => {
  const isPrevious = req.query.previous === 'true';
  const gameDate = req.query.date || '';
  const id = req.query.id || '';

  let gameData;
  if (id) {
    gameData = await getNextGame(id, gameDate, isPrevious);
  } else if (gameDate) {
    gameData = await getGameByDate(gameDate);
  } else {
    gameData = await getMostRecentGame();
  }

  // console.log(`Fetched game data:`, gameData);
  const allFields = gameData.map(item => item.fields);
  if (!gameData || gameData.length === 0) {
    return res.status(404).json({ error: 'Game not found' });
  }

  res.json({
    items: allFields,
    id: gameData[0].sys.id
  });
});


// single archive pages
app.get('/golf-logo-game/:date', async (req, res, next) => {
  try {
    const slug = req.params.date;
    const games = await getGameByDate(slug);
    if (games.length === 0) {
      // redirect to the most recent game if no game is found
      const mostRecentGame = await getMostRecentGame();
      const mostRecentGameDate = mostRecentGame.length > 0 ? mostRecentGame[0].fields.gameDate : '';
      return res.redirect(`/golf-logo-game/${mostRecentGameDate}`);
    }

    const game = games[0];
    const [previousGame, nextGame] = await Promise.all([
      getNextGame(game.sys.id, slug, true),
      getNextGame(game.sys.id, slug, false)
    ]);

    // get page data
    // 5OLmTAnLoOwmFsnfUhUPyO == pageSettings entry ID in Contentful
    const pageData = await getCustomEntries('pageSettings', 'title, description, introMessage, seoLogo', '5OLmTAnLoOwmFsnfUhUPyO');

    res.render('index', {
      gameDate: slug,
      previousGameDate: previousGame.length > 0 ? previousGame[0].fields.gameDate : '',
      nextGameDate: nextGame.length > 0 ? nextGame[0].fields.gameDate : '',
      pageData: pageData.length > 0 ? pageData[0] : null
    });
  } catch (err) {
    next(err);
  }
});


// post reuqest to save score data
app.post('/record-score', async (req, res) => {
  try {
    const { id, score } = req.body;
    const { totalScore, count, average } = await recordScore(id, score);

    res.json({ totalScore, count, average });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to record score' });
  }
});

// all games
app.get('/golf-logo-game-archive', async (req, res) => {
  // redirect to the most recent game
  try {
    const games = await getAllGames();
    // const obj = {};

    // get unique months and years from games to organize archive by month
    // const uniqueMonths = new Set();
    // games.forEach(game => {
    //   const { gameDate } = game.fields;
    //   const [year, month] = gameDate.split('-');
    //   const day = gameDate.split('-')[2];
    //   const date = new Date(year, month - 1, day);
    //   const monthName = date.toLocaleDateString('en-US', { month: 'long' });
    //   const monthYear = `${monthName} ${year}`;
    //   uniqueMonths.add(monthYear);
    // });


    const gamesFiltered = games.map((game, i) => {
      return {
        gameDate: game.fields.gameDate,
        gameDateNormalized: normalizeGameDate(game.fields.gameDate),
        link: `/golf-logo-game/${game.fields.gameDate}`,
        averageScore: game.fields.gameData?.averageScore || 0
      }
    });

    const sortedDesc = [...gamesFiltered].sort((a, b) => b.gameDate.localeCompare(a.gameDate));
    
    const gamesGrouped = Object.groupBy(sortedDesc, (item) => {
      // const dat = item.game
      // const year = item.gameDate.slice(0, 4);
      // const month = item.gameDate.slice(5, 7);
      const [year, month, day] = item.gameDate.split('-');
      const date = new Date(year, month - 1, day);
      const monthName = date.toLocaleDateString('en-US', { month: 'long' });

      return `${monthName} ${year}`;
    });


    // date
    // link (archvie date)
    // average score
    console.log(gamesGrouped)
    res.render('archive', {
      games: gamesGrouped
    });

  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to find archive' });
  }
});



app.listen(process.env.PORT || 8081, () => {
  console.log('connected to serverrrr');
});