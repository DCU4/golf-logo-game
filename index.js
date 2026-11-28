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

app.get('/api/game', async (req, res) => {
  const gameData = await getCustomEntries('game');
  const allFields = gameData.map(item => item.fields);
  console.log(allFields);
  res.json({items: allFields});
});


app.listen(process.env.PORT || 8081, () => {
  console.log('connected to serverrrr');
});
