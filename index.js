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

const client = contentful.createClient({
  space: SPACE_ID,
  accessToken: ACCESS_TOKEN
});


app.use(express.static(__dirname + '/views')); // html
app.use(express.static(__dirname + '/public')); // js, css, images
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cors());
app.set('view engine', 'ejs');


async function getAllGames() {
  const entries = await client.getEntries({ 
    content_type: 'game'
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

// need function to query for previous or next game
async function getNextGame(id, gameDate, previous=false) {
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
    values = 'fields.'+splitValues.join(',fields.');
  }
  const entries = await client.getEntries({ content_type: entry, select: values, 'sys.id': id })
  return entries.items
}

app.get('/', async (req, res) => {
  // redirect to the most recent game
  const mostRecentGame = await getMostRecentGame();
  const mostRecentGameDate = mostRecentGame.length > 0 ? mostRecentGame[0].fields.gameDate : '';
  res.redirect(`/golf-logo-game/${mostRecentGameDate}`);
});

app.get('/golf-logo-game', async (req, res) => {
  // res.sendFile('public/index.html', { root: __dirname });
  // get previous and next game dates for navigation
  // const mostRecentGame = await getMostRecentGame();
  // const previousGame = mostRecentGame.length > 0 ? await getNextGame(mostRecentGame[0].sys.id, mostRecentGame[0].fields.gameDate, true) : [];
  // const nextGame = mostRecentGame.length > 0 ? await getNextGame(mostRecentGame[0].sys.id, mostRecentGame[0].fields.gameDate, false) : [];
  // res.render('index', {
  //   gameDate: mostRecentGame.length > 0 ? mostRecentGame[0].fields.gameDate : null,
  //   previousGameDate: previousGame.length > 0 ? previousGame[0].fields.gameDate : '',
  //   nextGameDate: nextGame.length > 0 ? nextGame[0].fields.gameDate : ''
  // });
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

  res.json({items: allFields, id: gameData[0].sys.id});
});


// archive pages: resolved per request so new games work without a restart
app.get('/golf-logo-game/:date', async (req, res, next) => {
  try {
    const slug = req.params.date;
    const games = await getGameByDate(slug);
    if (games.length === 0) {
      // actually, redirect to the most recent game if no game is found
      const mostRecentGame = await getMostRecentGame();
      const mostRecentGameDate = mostRecentGame.length > 0 ? mostRecentGame[0].fields.gameDate : '';
      return res.redirect(`/golf-logo-game/${mostRecentGameDate}`);
      // return res.status(404).send('Game not found');
    }
    const game = games[0];
    const [previousGame, nextGame] = await Promise.all([
      getNextGame(game.sys.id, slug, true),
      getNextGame(game.sys.id, slug, false)
    ]);
    res.render('index', {
      gameDate: slug,
      previousGameDate: previousGame.length > 0 ? previousGame[0].fields.gameDate : '',
      nextGameDate: nextGame.length > 0 ? nextGame[0].fields.gameDate : ''
    });
  } catch (err) {
    next(err);
  }
});

app.listen(process.env.PORT || 8081, () => {
  console.log('connected to serverrrr');
});
