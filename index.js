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


// app.use(express.static(__dirname + '/views')); // html
app.use(express.static(__dirname + '/public')); // js, css, images
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cors());
// app.set('view engine', 'ejs')


async function getAllGames() {
  const entries = await client.getEntries({ 
    content_type: 'game'
  });
  return entries.items
}

async function getTodaysGame() {
  const gameDate = new Date().toISOString().slice(0, 10);
  const entries = await client.getEntries({ 
    content_type: 'game',
    'fields.gameDate': gameDate
  });
  // if none then get the most recent game
  if (entries.items.length === 0) {
    const recentEntries = await client.getEntries({
      content_type: 'game',
      order: '-fields.gameDate',
      limit: 1
    });
    return recentEntries.items;
  }
  return entries.items
}

// API endpoint to fetch game data, either by today's date or a specific date query parameter
// Currently onlt supports fetching by exact date and optionally the previous game
async function getGameByDate(gameDate, previous = false) {
  // console.log(`Fetching game by date: ${gameDate}, previous: ${previous}`);
  const entries = await client.getEntries({ 
    content_type: 'game',
    'fields.gameDate[gte]': gameDate,
    'fields.gameDate[lte]': gameDate
  });
  
  // TODO: hide prev or next buttons if we are at the most recent or oldest game for that date

  // if none then get the previous or next game based on the 'previous' flag
  if (entries.items.length === 0) {
    console.log(`No game found for date: ${gameDate}, fetching ${previous ? 'previous' : 'next'} game.`);
    const recentEntries = await client.getEntries({
      content_type: 'game',
      order: previous ? 'fields.gameDate' : '-fields.gameDate',
      limit: 1
    });
    return recentEntries.items;
  }
  return entries.items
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
  res.send('working :)');
});

app.get('/golf-logo-game', async (req, res) => {
  res.sendFile('public/index.html', { root: __dirname });
});

app.get('/api/game', async (req, res) => {
  // if query parameter 'date' is provided, get the game by that date
  const gameDate = req.query.date;
  const isPrevious = req.query.previous === 'true';
  const gameData = gameDate ? await getGameByDate(gameDate, isPrevious) : await getTodaysGame();
  // console.log(`Fetched game data:`, gameData);
  const allFields = gameData.map(item => item.fields);
  res.json({items: allFields});
});



app.listen(process.env.PORT || 8081, () => {
  console.log('connected to serverrrr');
});
