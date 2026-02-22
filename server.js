require("dotenv").config();
const express = require("express");
const axios = require("axios");
const jwt = require("jsonwebtoken");
const sqlite3 = require("sqlite3").verbose();
const fs = require("fs");
const app = express();

app.use(express.json());
app.use(express.static("public"));

const db = new sqlite3.Database("./users.db");

db.serialize(()=>{
 db.run("CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT, password TEXT, role TEXT)");
});

const PORT = process.env.PORT || 3000;
const SHOP = process.env.SHOP;
const TOKEN = process.env.TOKEN;
const SECRET = process.env.JWT_SECRET || "secret";

/* ---------- AUTH ---------- */
app.post("/register",(req,res)=>{
 const {username,password,role} = req.body;
 db.run("INSERT INTO users(username,password,role) VALUES(?,?,?)",
 [username,password,role||"user"],
 ()=> res.send("User created"));
});

app.post("/login",(req,res)=>{
 const {username,password} = req.body;
 db.get("SELECT * FROM users WHERE username=? AND password=?",
 [username,password],
 (err,user)=>{
   if(!user) return res.status(401).send("Invalid");
   const token = jwt.sign(user,SECRET);
   res.json({token});
 });
});

function auth(req,res,next){
 const header = req.headers.authorization;
 if(!header) return res.sendStatus(403);
 const token = header.split(" ")[1];
 jwt.verify(token,SECRET,(err,user)=>{
  if(err) return res.sendStatus(403);
  req.user=user;
  next();
 });
}

/* ---------- SHOPIFY ---------- */
async function getOrders(){
 const response = await axios.get(
  `https://${SHOP}.myshopify.com/admin/api/2024-01/orders.json`,
  { headers:{ "X-Shopify-Access-Token":TOKEN } }
 );
 return response.data.orders;
}

app.get("/orders",auth,async(req,res)=>{
 try{
  const orders = await getOrders();
  res.json(orders);
 }catch(e){res.status(500).send("API error")}
});

/* ---------- ANALYTICS ---------- */
app.get("/analytics",auth,async(req,res)=>{
 const orders = await getOrders();
 const data={
  total: orders.length,
  revenue: orders.reduce((s,o)=>s+parseFloat(o.total_price),0),
  paid: orders.filter(o=>o.financial_status==="paid").length,
  pending: orders.filter(o=>!o.fulfillment_status).length
 };
 res.json(data);
});

/* ---------- CSV EXPORT ---------- */
app.get("/export",auth,async(req,res)=>{
 const orders = await getOrders();
 let csv="id,total,status\n";
 orders.forEach(o=>{
  csv+=`${o.id},${o.total_price},${o.financial_status}\n`;
 });
 fs.writeFileSync("orders.csv",csv);
 res.download("orders.csv");
});

app.listen(PORT,()=>console.log("Server running "+PORT));