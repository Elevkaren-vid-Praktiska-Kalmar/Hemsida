const mongoose=require('mongoose');
const schema=new mongoose.Schema({token:{type:String,required:true,unique:true},userId:{type:mongoose.Schema.Types.ObjectId,required:true},version:{type:Number,required:true},binding:{type:String,required:true},purpose:{type:String,enum:['register','login','manage','grant'],required:true},challenge:String,origin:String,rpID:String,name:String,expiresAt:{type:Date,required:true}});
schema.index({expiresAt:1},{expireAfterSeconds:0});
module.exports=mongoose.model('WebAuthnChallenge',schema);
