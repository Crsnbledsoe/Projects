const express = require('express');
const fs = require('fs');
const app = express();
const morgan = require('morgan');

const notify = require("./notify.js");

app.use(express.urlencoded({
   extended: true,
   limit: '10mb'})
);
app.use(express.json())


const db = require('./db/connection')
console.log(db);


db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

require('./db/2xko-schema');
require('./db/t8-schema');

console.log('webhook_loaded:', Boolean(process.env.DISCORD_WEBHOOK_URL));


//create table if it doesn't exist

/*db.exec(`CREATE TABLE IF NOT EXISTS matches (
   id INTEGER PRIMARY KEY AUTOINCREMENT,
   fighter1 TEXT NOT NULL,
   fighter2 TEXT NOT NULL,
   oppfighter1 TEXT NOT NULL,
   oppfighter2 TEXT NOT NULL,
   result TEXT NOT NULL,
   event_timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
)`);*/


//db.exec(`ALTER TABLE matches
//ADD COLUMN uniqueId number`);

//get static files
app.use(express.static('Public'));

//listen for requests
app.listen(3000, '0.0.0.0');

app.use(morgan('dev'));

app.use((req, res, next) => {
    console.log('Request received');
    console.log(('host: ' , req.hostname));
    console.group('path: ', req.path);
    console.log('method: ', req.method);
    next();
});
app.get('/', (req, res) => {
   res.sendFile('./HTML/2XKOT.html', {root: __dirname})
});

app.get('/Smash.html', (req, res) => {
   res.sendFile('./HTML/Smash.html', {root: __dirname})
});


//creating endpoint to receive data from the form
   //listening for post requests to /submit-match from index.js
app.post('/submit-match', ( req, res) => {
      const { fighter1, fighter2, oppfighter1, oppfighter2, result } = req.body;
      console.log(req.body);
//try/catch
      try {
      const stmt = db.prepare('INSERT INTO matches (fighter1, fighter2, oppfighter1, oppfighter2, result) VALUES (?, ?, ?, ?, ?)');
      stmt.run(fighter1, fighter2, oppfighter1, oppfighter2, result);
      res.send('Match data received and stored successfully');
} catch (err) {
      console.error('Error inserting match data: ', err);
      res.status(500).send('An error occurred while storing match data');
      return;
   }
})

app.get(`/match-Display`, (req, res) => {
   try {
  const matchPrep = db.prepare (`SELECT * FROM matches
   LIMIT 10`);
  const displayMatch = matchPrep.all();
  res.json(displayMatch);
   } catch (err) {
      console.error(`Error retrieving/displaying match data`, err);
      res.status(500).send(`An error occurred while retrieving/storing match data`);
      return;
   }
})

app.get(`/dataForCharts` , (req, res) => {
   try{
      const DataForChartsPrep = db.prepare (`SELECT * FROM matches`);
      const myDataForCharts = DataForChartsPrep.all();
      res.json(myDataForCharts);
   } catch (err) {
      console.error(`Error retrieving data required for charts`, err);
      res.status(500).send(`An error occured while retrieving data for charts`);
   }


})

//filtering request for oppoenet fighter data
app.get(`/oppFighterData`, (req, res) => {
   try {
      const oppFighterPrep = db.prepare (`SELECT id, oppfighter1, oppfighter2, result 
         FROM matches
         WHERE result = 'Lost'`);
      const oppFighterData = oppFighterPrep.all();
      res.json(oppFighterData)
      } catch (err) {
         console.error(`Error retrieving/displaying opponent Fighter Data`, err);
         res.status(500).send(``)
         return;
      }
})

//route for handling deletion of single match
app.delete('/match-Delete/:id', (req, res) =>{
   console.log(`request recievedadsf`)
   try {
      console.log(`delete request recieved`)
      const id = Number(req.params.id)
      const deleteMatch = db.prepare(`DELETE FROM matches
      WHERE id = ?`);
      const result = deleteMatch.run(id);
      if (result.changes === 0) {
         return res.status(404).json({ error: `Match not found`});
      }

      res.json({success: true});
   }
   catch (err) {
      console.error(`error delting match`,err);
      res.status(500).json({error: err.message });   
   }
})


app.get('/loadMore', (req, res) => {
   try{
   console.log("LoadMore recieved");
   const offset = Number(req.query.offset)
   console.log(offset);
   const nextTenMatches = db.prepare(`SELECT id, fighter1, fighter2, oppfighter1, oppfighter2, result
      FROM matches
      LIMIT 10
      OFFSET ?`)
   const sendNextTenMatches = nextTenMatches.all(offset)
   res.json(sendNextTenMatches)
   }
   
   catch(err){
      console.error('error loading more matches');
      res.status(500).json({error: err.message});
   }
   
}
)




//t8 routes
app.post('/api/t8/fetch', async (req, res) => {
   let currentMatch = null
   try{
      console.log('gmrr')
      const beforeParam = Math.floor(Date.now()/1000)
      const response = await fetch(`https://wank.wavu.wiki/api/replays/?before=${beforeParam}&_format=json`)
      console.log('gmrr')
      const t8matches = await response.json();
      const stmt = db.prepare('INSERT INTO t8players (polaris_id, user_id, username) VALUES (?, ?, ?) ON CONFLICT(polaris_id) DO UPDATE SET username = excluded.username');
      const versionCheck = db.prepare(`INSERT INTO t8Versions(game_version) VALUES (?) ON CONFLICT(game_version) DO NOTHING`)
      const matches = db.prepare('INSERT INTO t8matches (battle_at, battle_type, game_version, p1_polaris_id, p1_user_id, p1_chara_id, p1_rank, p1_rating_before, p1_rating_change, p1_rounds, p2_polaris_id, p2_user_id, p2_chara_id, p2_rank, p2_rating_before, p2_rating_change, p2_rounds, stage_id, winner) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,? ) ON CONFLICT(battle_at,p1_polaris_id,p2_polaris_id) DO NOTHING')
      const charaIdCheck = db.prepare(`INSERT INTO T8Characters(p1_chara_id,p2_chara_id) VALUES (?, ?) ON CONFLICT(p1_chara_id, p2_chara_id) DO NOTHING`);
      const newChars = []
      const newVers = [];
      for (const match of t8matches) {
         currentMatch = match
         //if (match.p1_rating_before == null) console.log(match)
         const { p1_polaris_id, p1_user_id, p1_name, p2_polaris_id, p2_user_id, p2_name, battle_at, battle_type, game_version, p1_chara_id, p1_rank, p1_rating_before, p1_rating_change, p1_rounds, p2_chara_id, p2_rank, p2_rating_before, p2_rating_change, p2_rounds, stage_id, winner} = match 
         const versionResult = versionCheck.run(game_version);
         if (versionResult.changes === 1 ) {
            newVers.push(game_version)
         }
         const charaResult = charaIdCheck.run(char_id);
         if (charaResult.changes === 1){
            newChars.push()
         };


         //console.log(result);
         //console.log(game_version)
         //console.log(p1_chara_id, p1_rank, p2_chara_id, p2_rank)
         stmt.run(p1_polaris_id, p1_user_id, p1_name);
         stmt.run(p2_polaris_id, p2_user_id, p2_name);
         matches.run( battle_at, battle_type, game_version, p1_polaris_id, p1_user_id, p1_chara_id, p1_rank, p1_rating_before, p1_rating_change, p1_rounds, p2_polaris_id, p2_user_id, p2_chara_id, p2_rank, p2_rating_before, p2_rating_change, p2_rounds, stage_id, winner)
      }
      if (newVers.length >0){
      try {
   await notify.versionNotifications(newVers);
      }
      catch(err) {
         console.error(`error sending discord notification`, err)
      }};
      if (newChars.length > 0){
         try{ //create a function to send discord notification for new characters}
   await notify.charaNotifications(newChars)
         }
         catch(err) {
            console.error(`error sending discord cnaracter notifications`, err)
         }
            res.send(t8matches)
   } }catch (err) {
console.error(`error retrieving matches`, err)
console.error(`error on match`, currentMatch)
console.log(`error retrieving matches.`)
res.status(500).json({error: err.message});
   }
}
);
//nodemon save change test

//run once to insert character ids, names, and patch added
app.post('/api/t8/addcharacters', (req, res) => {
   console.log("add characters backend received reques")
   try{
   const knownCharacters = [
      {char_id: 0, char_name: "Paul", game_version: 10000, archetype_id: 5}, 
      {char_id: 1, char_name: "Law", game_version: 1000, archetype_id: 7 }, 
      {char_id: 2, char_name: "King", game_version: 10000, archetype_id: 2}, 
      {char_id: 3, char_name: "Yoshimitsu", game_version: 10000, archetype_id: 8}, 
      {char_id: 4, char_name: "Hwoarang", game_version: 10000, archetype_id: 6}, 
      {char_id: 5, char_name: "Ling Xiaoyu", game_version: 10000, archetype_id: 1}, 
      {char_id: 6, char_name: "Jin", game_version: 10000, archetype_id: 3}, 
      {char_id: 7, char_name: "Bryan", game_version: 10000, archetype_id: 6}, 
      {char_id: 8, char_name: "Kazuya", game_version: 10000, archetype_id: 3}, 
      {char_id: 9, char_name: "Steve",game_version: 10000, archetype_id: 1},
      {char_id: 10, char_name:"Jack-8", game_version: 10000, archetype_id: 5},
      {char_id: 11, char_name: "Asuka", game_version: 10000, archetype_id: 0},
      {char_id: 12, char_name: "Devil Jin", game_version: 10000, archetype_id: 3},
      {char_id: 13, char_name: "Feng", game_version: 10000, archetype_id: 0}, 
      {char_id: 14, char_name: "Lili", game_version: 10000, archetype_id: 1}, 
      {char_id: 15, char_name: "Dragunov", game_version: 10000, archetype_id: 2}, 
      {char_id: 16, char_name: "Leo", game_version: 10000, archetype_id: 0}, 
      {char_id: 17, char_name: "Lars", game_version: 10000, archetype_id: 0}, 
      {char_id: 18, char_name: "Alisa", game_version: 10000, archetype_id: 7}, 
      {char_id: 19, char_name: "Claudio", game_version: 10000, archetype_id: 9}, 
      {char_id: 20, char_name: "Shaheen", game_version: 10000, archetype_id: 7}, 
      {char_id: 21, char_name: "Nina", game_version: 10000, archetype_id: 8},
      {char_id: 22, char_name: "Lee",game_version: 10000, archetype_id: 7},
      {char_id: 23, char_name: "Kuma", game_version: 10000, archetype_id: 2}, 
      {char_id: 24, char_name: "Panda", game_version: 10000, archetype_id: 2}, 
      {char_id: 28, char_name: "Zafina", game_version: 10000, archetype_id: 1}, 
      {char_id: 29, char_name: "Leroy",game_version: 10000, archetype_id: 9}, 
      {char_id: 32, char_name: "Jun", game_version: 10000, archetype_id: 1}, 
      {char_id: 33, char_name: "Reina", game_version: 10000, archetype_id: 3 },
      {char_id: 34, char_name: "Azucena", game_version: 10000, archetype_id: 1}, 
      {char_id: 35, char_name: "Victor", game_version: 10000, archetype_id: 0}, 
      {char_id: 36, char_name: "Raven", game_version: 10000, archetype_id: 1}, 
      {char_id: 38, char_name: "Eddy", game_version: 10301, archetype_id: 8}, 
      {char_id: 39, char_name: "Lidia", game_version: 10601, archetype_id: 7}, 
      {char_id: 40, char_name: "Heihachi", game_version: 10801, archetype_id: 3}, 
      {char_id: 41, char_name: "Clive", game_version: 11001, archetype_id: 7}, 
      {char_id: 42, char_name: "Anna", game_version: 20001, archetype_id: 4}, 
      {char_id: 43, char_name: "Fahkumram", game_version: 20301, archetype_id: 6}, 
      {char_id: 44, char_name: "Armor King", game_version: 20601, archetype_id: 2}, 
      {char_id: 45, char_name: "Miary Zo", game_version: 20800, archetype_id: 2}, 
      {char_id: 46, char_name: "Kunimitsu", game_version: 30101, archetype_id: 8},
      {char_id: 47, char_name: "Bob", game_version: 30201, archetype_id: 7},
      {char_id: 48, char_name: "Roger Jr.", game_version: 30301}]

      //console.log(knownCharacters);
   const characters = db.prepare('INSERT INTO t8characters(char_id, char_name, game_version, archetype_id) VALUES(?,?,?,?) ON CONFLICT(char_id) DO UPDATE SET char_id = excluded.char_id')
   for (const character of knownCharacters) {
   characters.run(character.char_id,character.char_name, character.game_version, character.archetype_id)
   }
   res.send('characters added to table successfully');
}
catch(err) {
   console.error('Error adding characters to t8characters table');
   console.log('error adding characters to t8Characters table');
   res.status(500).json({error: err.message});
}
})

//one time route to insert ranks and ids into ranks tables
app.post('/api/t8/rank-seed', (req, res) => {
   try{
      const knownRanks = [{rank_id: 0, en_name: "Beginner", ja_name: "入門生", slug: "beginner", color: "Brown", division: "Brown", f_rank: "" },
         {rank_id: 1, en_name: "First Dan", ja_name: "初段", slug: "first-dan", color: "Silver", division: "Silver", f_rank: ""}, 
         {rank_id: 2, en_name: "Second Dan", ja_name: "二段", slug: "second-dan", color: "Silver", division: "Silver", f_rank: ""},
         {rank_id: 3, en_name: "Fighter", ja_name: "勇士", slug: "fighter", color: "Turquoise", division: "Turquoise", f_rank: ""},
         {rank_id: 4, en_name: "Strategist", ja_name: "策士", slug: "strategist", color: "Turquoise", division: "Turquoise", f_rank: ""},
         {rank_id: 5, en_name: "Combatant", ja_name: "闘士", slug: "combatant", color: "Turquoise", division: "Turquoise", f_rank: ""},
         {rank_id: 6, en_name: "Brawler", ja_name: "餓狼", slug: "brawler", color: "Green", division: "Green", f_rank: ""},
         {rank_id: 7, en_name: "Ranger", ja_name: "荒鷲", slug: "ranger", color: "Green", division: "Green", f_rank: ""},
         {rank_id: 8, en_name: "Cavalry", ja_name: "猛象", slug: "cavalry", color: "Green", division: "Green", f_rank: ""},
         {rank_id: 9, en_name: "Warrior", ja_name: "剛拳", slug: "warrior", color: "Yellow", division: "Yellow", f_rank: ""},
         {rank_id: 10, en_name: "Assailant", ja_name: "邪拳", slug: "assailant", color: "Yellow", division: "Yellow", f_rank: ""},
         {rank_id: 11, en_name: "Dominator", ja_name: "戒拳", slug: "dominator", color: "Yellow", division: "Yellow", f_rank: ""},
         {rank_id: 12, en_name: "Vanquisher", ja_name: "修羅", slug: "vanquisher", color: "Orange", division: "Orange", f_rank: ""},
         {rank_id: 13, en_name: "Destroyer", ja_name: "羅刹", slug: "destroyer", color: "Orange", division: "Orange", f_rank: ""},
         {rank_id: 14, en_name: "Eliminator", ja_name: "羅傑", slug: "eliminator", color: "Orange", division: "Orange", f_rank: ""},
         {rank_id: 15, en_name: "Garyu", ja_name: "臥龍", slug: "garyu", color: "Red", division: "Red", f_rank: ""},
         {rank_id: 16, en_name: "Shinryu", ja_name: "真龍", slug: "shinryu", color: "Red", division: "Red", f_rank: ""},
         {rank_id: 17, en_name: "Tenryu", ja_name: "天龍", slug: "tenryu", color: "Red", division: "Red", f_rank: ""},
         {rank_id: 18, en_name: "Mighty Ruler", ja_name: "拳帝", slug: "mighty-ruler", color: "Ruler", division: "Ruler", f_rank: ""},
         {rank_id: 19, en_name: "Flame Ruler", ja_name: "炎帝", slug: "flame-ruler", color: "Ruler", division: "Ruler", f_rank: ""},
         {rank_id: 20, en_name: "Battle Ruler", ja_name: "炎帝", slug: "battle-ruler", color: "Ruler", division: "Ruler", f_rank: ""},
         {rank_id: 21, en_name: "Fujin", ja_name: "風神", slug: "fujin", color: "Blue", division: "Blue", f_rank: ""},
         {rank_id: 22, en_name: "Raijin", ja_name: "雷神", slug: "raijin", color: "Blue", division: "Blue", f_rank: ""},
         {rank_id: 23, en_name: "Kishin", ja_name: "鬼神", slug: "kishin", color: "Blue", division: "Blue", f_rank: ""},
         {rank_id: 24, en_name: "Bushin", ja_name: "武神", slug: "bushin", color: "Blue", division: "Blue", f_rank: ""},
         {rank_id: 25, en_name: "Tekken King", ja_name: "鉄拳王", slug: "tekken-king", color: "Gold", division: "Purple", f_rank: ""},
         {rank_id: 26, en_name: "Tekken Emperor", ja_name: "鉄拳覇皇", slug: "tekken-emperor", color: "Gold", division: "Purple", f_rank: ""},
         {rank_id: 27, en_name: "Tekken God", ja_name: "鉄拳神", slug: "tekken-god", color: "Gold", division: "Gold", f_rank: ""},
         {rank_id: 28, en_name: "Tekken God Supreme", ja_name: "鉄拳神極", slug: "tekken-god-supreme", color: "Gold", division: "Gold", f_rank: ""},
         {rank_id: 29, en_name: "Tekken God of Destruction", ja_name: "破壊神", slug: "tekken-god-of-destruction", color: "God of Destruction", division: "God of Destruction", f_rank: ""},
         {rank_id: 30, en_name: "Tekken God of Destruction 1", ja_name: "破壊神壱", slug: "tekken-god-of-destruction-1", color: "God of Destruction", division: "God of Destruction", f_rank: ""},
         {rank_id: 31, en_name: "Tekken God of Destruction 2", ja_name: "破壊神弐", slug: "tekken-god-of-destruction-2", color: "God of Destruction", division: "God of Destruction", f_rank: ""},
         {rank_id: 32, en_name: "Tekken God of Destruction 3", ja_name: "破壊神参", slug: "tekken-god-of-destruction-3", color: "God of Destruction", division: "God of Destruction", f_rank: ""},
         {rank_id: 33, en_name: "Tekken God of Destruction 4", ja_name: "破壊神肆", slug: "tekken-god-of-destruction-4", color: "God of Destruction", division: "God of Destruction", f_rank: ""},
         {rank_id: 34, en_name: "Tekken God of Destruction 5", ja_name: "破壊神伍", slug: "tekken-god-of-destruction-5", color: "God of Destruction", division: "God of Destruction", f_rank: ""},
         {rank_id: 35, en_name: "Tekken God of Destruction 6", ja_name: "破壊神陸", slug: "tekken-god-of-destruction-6", color: "God of Destruction", division: "God of Destruction", f_rank: ""},
         {rank_id: 36, en_name: "Tekken God of Destruction 7", ja_name: "破壊神漆", slug: "tekken-god-of-destruction-7", color: "God of Destruction", division: "God of Destruction", f_rank: ""},
         {rank_id: 37, en_name: "Tekken God of Destruction ∞", ja_name: "破壊神∞", slug: "tekken-god-of-destruction-∞", color: "God of Destruction", division: "God of Destruction", f_rank: ""},

      ]
      const ranks = db.prepare(`INSERT  INTO t8ranks(rank_id, en_name, ja_name, slug, color, division, f_rank) VALUES(?,?,?,?,?,?,?)`)
   for(const rank of knownRanks) {
      ranks.run(rank.rank_id, rank.en_name, rank.ja_name, rank.slug, rank.color, rank.division, rank.f_rank)
   }
      res.send("ranks added succesfully")
   }
   catch(err){
      console.error(`Error adding ranks to t8ranks table`);
      console.log(`Error adding ranks to the t8ranks table`);
      res.status(500).json({error: err.message});

   }
})

//
app.post('/api/t8/game-version-seed', (req, res) => {
   try {
     const knownVersion = [{game_version: 10104, date_added: 1707307200, season_id: 0}, {game_version: 10201, date_added: 1709172000, season_id: 0}, {game_version: 10301, date_added: 1712008800, season_id: 1}, {game_version: 10302, date_added: 1714114800, season_id: 1 },{game_version: 10400, date_added: 1715151600, season_id: 1},{game_version: 10500, date_added: 1718089200, season_id: 1}, {game_version: 10601, date_added: 1721707200, season_id: 1},{game_version: 10602, date_added: 1722927780, season_id: 1},{game_version: 10700, date_added: 1725350580, season_id: 1},{game_version: 10801, date_added: 1727755200, season_id: 1},{game_version: 10901, date_added: 1730185200, season_id: 1} , {game_version: 11001, date_added: 1734411600, season_id: 1}, {game_version: 11100, date_added: 1736827200, season_id: 1},{game_version: 11201, date_added:1739851200, season_id: 1},{game_version: 11300, date_added: 1741669200, season_id: 1},{game_version: 20001, date_added: 1743480000, season_id: 2}, {game_version: 20002, date_added: 1744866180, season_id: 2},{game_version: 20100, date_added: 1747119600, season_id: 2},{game_version: 20200, date_added: 1748925000, season_id: 2}, {game_version: 20301, date_added: 1751947200, season_id: 2},{game_version: 20302, date_added: 1753155000, season_id: 2},{game_version: 20400, date_added: 1754368200, season_id: 2},{game_version: 20500, date_added: 1756794600, season_id: 2},{game_version: 20601, date_added: 1760421600, season_id: 2}, {game_version: 20602, date_added: 1761705000, season_id: 2}, {game_version: 20800, date_added: 1764644400, season_id: 2},{game_version: 20801, date_added: 1765852200, season_id: 2},{game_version: 30000, date_added: 1773723600, season_id: 3}, {game_version: 30001, date_added: 1774492200, season_id: 3},{game_version: 30002, date_added: 1776319200, season_id: 3}, {game_version: 30101, date_added: 1779948000, season_id: 3}, {game_version: 30201, date_added: 1787198400, season_id: 3,},{game_version: 30202, date_added: 1789084800, season_id: 3}, {game_version: 30301, date_added: 1794434400, season_id: 3}, {game_version: 30302, date_added: 1795140000, season_id: 3}
      ]
      const versions = db.prepare( `INSERT INTO t8versions (game_version, patch_date, season_id) VALUES (?,?,?) ON CONFLICT(game_version) DO NOTHING`)
     for (const version of knownVersion)
      versions.run(version.game_version, version.date_added, version.season_id)
   res.send("versions")
   }
   catch(err){
      console.error(`Error adding patches table`)
      console.log(`Error adding patches table`)
      res.status(500).json({error: err.message});
   }
});


app.post(`/api/t8/add-seasons`, (req, res) => {
   try {
      const knownSeasons = [{id: 0, start_game_version: 10104}, {id: 1, start_game_version: 10301 }, {id: 2, start_game_version: 20001}, {id: 3, start_game_version: 30000}
      ]
      const seasons = db.prepare(`INSERT INTO t8seasons (id, start_game_version) VALUES (?,?) ON CONFLICT(id) DO NOTHING`)
      for (const season of knownSeasons)
      seasons.run(season.id, season.start_game_version)
      res.send("seasons table seeded")
      console.log("seasons seeded")
   }
   catch (err){
      console.error(`Error adding seasons table`)
      console.log(`Error adding seasons table`)
      res.status(500).json({error: err.message});
   }
   }
);


app.post(`/api/t8/add-rank-seasons`, (req, res) => {
   try {
      const knownRankSeason = [{ rank_id: 0, season_id: 0, points_to_promote: 0},{ rank_id: 0, season_id: 1, points_to_promote: 0}, { rank_id: 1, season_id: 2, points_to_promote: 0}, { rank_id: 1, season_id: 3, points_to_promote: 0},
       { rank_id: 1, season_id: 0, points_to_promote: 400} , { rank_id: 0, season_id: 1, points_to_promote: 400}, { rank_id: 1, season_id: 2, points_to_promote: 4000}, {rank_id: 1, season_id: 3, points_to_promote: 4000},
       {rank_id: 2, season_id: 0, points_to_promote: 1000}, {rank_id: 2, season_id: 1, points_to_promote: 1000},{ rank_id: 2, season_id: 2, points_to_promote: 8000}, {rank_id: 2, season_id: 3, points_to_promote: 8000},
       {rank_id: 3, season_id: 0, points_to_promote: 1600}, {rank_id: 3, season_id: 1, points_to_promote: 1600},{rank_id: 3, season_id: 2, points_to_promote: 1201},{rank_id: 3, season_id: 3, points_to_promote: 1200},
       {rank_id: 4, season_id: 0, points_to_promote: 2600}, {rank_id: 4, season_id: 1, points_to_promote: 2600}, {rank_id: 4, season_id: 2, points_to_promote: 17002}, {rank_id: 4, season_id: 3, points_to_promote: 17000},
       {rank_id: 5, season_id: 0, points_to_promote: 3400}, {rank_id: 5, season_id: 1, points_to_promote: 3400}, {rank_id: 5, season_id: 2, points_to_promote: 22003}, {rank_id: 5, season_id: 3, points_to_promote: 22000},
       {rank_id: 6, season_id: 0, points_to_promote: 4200}, {rank_id: 6, season_id: 1, points_to_promote: 4200}, {rank_id: 6, season_id: 2, points_to_promote: 27004},{rank_id: 6, season_id: 3, points_to_promote: 27000},
       {rank_id: 7, season_id: 0, points_to_promote: 5400}, {rank_id: 7, season_id: 1, points_to_promote: 5400}, {rank_id: 7, season_id: 2, points_to_promote: 33005}, {rank_id: 7, season_id: 3, points_to_promote: 33000}, 
       {rank_id: 8, season_id: 0, points_to_promote: 6400}, {rank_id: 8, season_id: 1, points_to_promote: 6400}, {rank_id: 8, season_id: 2, points_to_promote: 39006}, {rank_id: 8, season_id: 3, points_to_promote: 39000}, 
       {rank_id: 9, season_id: 0, points_to_promote: 7400}, {rank_id: 9, season_id: 1, points_to_promote: 7400}, {rank_id: 9, season_id: 2, points_to_promote: 45007}, {rank_id: 9, season_id: 3, points_to_promote: 45000}, 
       {rank_id: 10, season_id: 0, points_to_promote: 9200}, {rank_id: 10, season_id: 1, points_to_promote: 9200}, {rank_id: 10, season_id: 2, points_to_promote: 51008}, {rank_id: 10, season_id: 3, points_to_promote: 51000}, 
       {rank_id: 11, season_id: 0, points_to_promote: 10800}, {rank_id: 11, season_id: 1, points_to_promote: 10800}, {rank_id: 11, season_id: 2, points_to_promote: 57009}, {rank_id: 11, season_id: 3, points_to_promote: 57000}, 
       {rank_id: 12, season_id: 0, points_to_promote: 12400}, {rank_id: 12, season_id: 1, points_to_promote: 12400}, {rank_id: 12, season_id: 2, points_to_promote: 63010}, {rank_id: 12, season_id: 3, points_to_promote: 63000}, 
       {rank_id: 13, season_id: 0, points_to_promote: 14700}, {rank_id: 13, season_id: 1, points_to_promote: 14700}, {rank_id: 13, season_id: 2, points_to_promote: 70011}, {rank_id: 13, season_id: 3, points_to_promote: 70000}, 
       {rank_id: 14, season_id: 0, points_to_promote: 16600}, {rank_id: 14, season_id: 1, points_to_promote: 16600}, {rank_id: 14, season_id: 2, points_to_promote: 77012}, {rank_id: 14, season_id: 3, points_to_promote: 77000}, 
       {rank_id: 15, season_id: 0, points_to_promote: 18500}, {rank_id: 15, season_id: 1, points_to_promote: 18500}, {rank_id: 15, season_id: 2, points_to_promote: 84013}, {rank_id: 15, season_id: 3, points_to_promote: 84000}, 
       {rank_id: 16, season_id: 0, points_to_promote: 23100}, {rank_id: 16, season_id: 1, points_to_promote: 23100}, {rank_id: 16, season_id: 2, points_to_promote: 94014}, {rank_id: 16, season_id: 3, points_to_promote: 94000}, 
       {rank_id: 17, season_id: 0, points_to_promote: 27300}, {rank_id: 17, season_id: 1, points_to_promote: 27300}, {rank_id: 17, season_id: 2, points_to_promote: 104015}, {rank_id: 17, season_id: 3, points_to_promote: 104000}, 
       {rank_id: 18, season_id: 0, points_to_promote: 31500}, {rank_id: 18, season_id: 1, points_to_promote: 31500}, {rank_id: 18, season_id: 2, points_to_promote: 114016}, {rank_id: 18, season_id: 3, points_to_promote: 114000}, 
       {rank_id: 19, season_id: 0, points_to_promote: 36500}, {rank_id: 19, season_id: 1, points_to_promote: 36500}, {rank_id: 19, season_id: 2, points_to_promote: 125017}, {rank_id: 19, season_id: 3, points_to_promote: 125000}, 
       {rank_id: 20, season_id: 0, points_to_promote: 41100}, {rank_id: 20, season_id: 1, points_to_promote: 41100}, {rank_id: 20, season_id: 2, points_to_promote: 136018}, {rank_id: 20, season_id: 3, points_to_promote: 136000}, 
       {rank_id: 21, season_id: 0, points_to_promote: 45700}, {rank_id: 21, season_id: 1, points_to_promote: 45700}, {rank_id: 21, season_id: 2, points_to_promote: 147019}, {rank_id: 21, season_id: 3, points_to_promote: 147000}, 
       {rank_id: 22, season_id: 0, points_to_promote: 52300}, {rank_id: 22, season_id: 1, points_to_promote: 52300}, {rank_id: 22, season_id: 2, points_to_promote: 159020}, {rank_id: 22, season_id: 3, points_to_promote: 159000}, 
       {rank_id: 23, season_id: 0, points_to_promote: 58500}, {rank_id: 23, season_id: 1, points_to_promote: 58500}, {rank_id: 23, season_id: 2, points_to_promote: 171021}, {rank_id: 23, season_id: 3, points_to_promote: 171000}, 
       {rank_id: 24, season_id: 0, points_to_promote: 64700}, {rank_id: 24, season_id: 1, points_to_promote: 64700}, {rank_id: 24, season_id: 2, points_to_promote: 183022}, {rank_id: 24, season_id: 3, points_to_promote: 183000}, 
       {rank_id: 25, season_id: 0, points_to_promote: 70900}, {rank_id: 25, season_id: 1, points_to_promote: 70900}, {rank_id: 25, season_id: 2, points_to_promote: 195023}, {rank_id: 25, season_id: 3, points_to_promote: 195000}, 
       {rank_id: 26, season_id: 0, points_to_promote: 79100}, {rank_id: 26, season_id: 1, points_to_promote: 79100}, {rank_id: 26, season_id: 2, points_to_promote: 208024}, {rank_id: 26, season_id: 3, points_to_promote: 208000}, 
       {rank_id: 27, season_id: 0, points_to_promote: 87900}, {rank_id: 27, season_id: 1, points_to_promote: 87900}, {rank_id: 27, season_id: 2, points_to_promote: 222025}, {rank_id: 27, season_id: 3, points_to_promote: 222000}, 
       {rank_id: 28, season_id: 0, points_to_promote: 97300}, {rank_id: 28, season_id: 1, points_to_promote: 97300}, {rank_id: 28, season_id: 2, points_to_promote: 237026}, {rank_id: 28, season_id: 3, points_to_promote: 237026}, 
       {rank_id: 29, season_id: 0, points_to_promote: 109700}, {rank_id: 29, season_id: 1, points_to_promote: 109700}, {rank_id: 29, season_id: 2, points_to_promote: 253027}, {rank_id: 28, season_id: 3, points_to_promote: 253000}, 
       {rank_id: 30, season_id: 0}, {rank_id: 30, season_id: 1}, {rank_id: 30, season_id: 2, points_to_promote: 308028}, {rank_id: 30, season_id: 3, points_to_promote: 275000}, 
       {rank_id: 31, season_id: 0}, {rank_id: 31, season_id: 1}, {rank_id: 31, season_id: 2, points_to_promote: 330029}, {rank_id: 31, season_id: 3, points_to_promote: 295000}, 
       {rank_id: 32, season_id: 0}, {rank_id: 32, season_id: 1}, {rank_id: 32, season_id: 2, points_to_promote: 352030}, {rank_id: 32, season_id: 3, points_to_promote: 315000}, 
       {rank_id: 33, season_id: 0}, {rank_id: 33, season_id: 1}, {rank_id: 33, season_id: 2, points_to_promote: 374031}, {rank_id: 33, season_id: 3, points_to_promote: 335000}, 
       {rank_id: 34, season_id: 0}, {rank_id: 34, season_id: 1}, {rank_id: 34, season_id: 2, points_to_promote: 396032}, {rank_id: 34, season_id: 3, points_to_promote: 355000}, 
       {rank_id: 35, season_id: 0}, {rank_id: 35, season_id: 1}, {rank_id: 35, season_id: 2, points_to_promote: 418033}, {rank_id: 35, season_id: 3, points_to_promote: 375000}, 
       {rank_id: 36, season_id: 0}, {rank_id: 36, season_id: 1}, {rank_id: 36, season_id: 2, points_to_promote: 440034}, {rank_id: 36, season_id: 3, points_to_promote: 400000}, 
       {rank_id: 37, season_id: 0}, {rank_id: 37, season_id: 1}, {rank_id: 37, season_id: 2, points_to_promote: 462035}, {rank_id: 37, season_id: 3, points_to_promote: 430000}, 
      ]
      const rankseasons = db.prepare(`INSERT INTO t8rankseasons(rank_id, season_id, points_to_promote) VALUES (?,?,?) ON CONFLICT(rank_id, season_id) DO NOTHING`)
      for (const rankseason of knownRankSeason)
         rankseasons.run(rankseason.rank_id,rankseason.season_id,rankseason.points_to_promote)
      console.log("rank season table seeded")
         res.send('rankseasons seeded');

   }
   catch(err){
      console.error(`Error adding rank-seasons stable`)
      console.log(`Error adding rank-seasons table`)
      res.status(500).json({error: err.message});
   }
   }
);

app.post(`/api/t8/add-t8archetypes`, (req, res) => {
   try {
      const knownt8archetypes = [{archetype_id: 0, archetype_name: "All-Rounder"}, {archetype_id: 1, archetype_name: "Evasive"}, {archetype_id: 2, archetype_name: "Grappler"}, {archetype_id: 3, archetype_name: "Mishima"}, {archetype_id: 4, archetype_name: "Mix-Up"}, {archetype_id: 5, archetype_name: "Power"}, {archetype_id: 6, archetype_name: "Pressure"}, {archetype_id: 7, archetype_name: "Rushdown"}, {archetype_id: 8, archetype_name: "Stance"}, {archetype_id: 9, archetype_name: "Zoner"}
      ]
      const archetypes = db.prepare(`INSERT INTO t8archetypes(archetype_id, archetype_name, f_archetype) VALUES (?,?,?) ON CONFLICT(archetype_id) DO NOTHING`)
      for (const archetype of knownt8archetypes)
         archetypes.run(archetype.archetype_id, archetype.archetype_name, archetype.f_archetype)
      console.log("archetypes table seeded")
      res.send('archetypes seeded');

   }
   catch(err){
      console.error(`Error adding t8archetypes`)
      console.log(`Error adding t8archetypes table`)
      res.status(500).json({error: err.message})
   }
});


app.get('/Tekken8.html', (req, res) => {
   res.sendFile('./HTML/Tekken8.html', {root: __dirname})
});





//404
app.use((req, res) => {
    res.status(404).sendFile('./HTML/404.html', {root: __dirname})
})


//app.get('/2XKOT', (req, res) => {
   // res.send('<p>Home Page</p>') 
//});
//fs.writeFile('./test1.txt', 'hello world', (err) => {

   // if (err) {
  //      console.error(err);
        return;
   // }
//
 //   console.log('File written successfully');
//});
//

//rank_id 34= godV rank35 = godVI 
//testing 