const mongoose=require('mongoose');
const options={_id:false,id:false};
const appeal=new mongoose.Schema({body:{type:String,required:true,maxlength:1500},status:{type:String,enum:['pending','accepted','denied'],required:true},submittedAt:Date,decidedAt:Date,decisionReason:{type:String,maxlength:1000},reviewedBy:String},options);
const moderationCase=new mongoose.Schema({
 id:{type:String,required:true},type:{type:String,enum:['warning','mute','ban','removal'],required:true},reason:{type:String,required:true,maxlength:1000},
 createdAt:{type:Date,required:true},until:Date,issuedBy:String,automatic:Boolean,triggerCaseId:String,
 reportId:String,manualRequestId:String,commentType:{type:String,enum:['news','confession']},commentId:String,commentBody:{type:String,maxlength:1000},reportReason:{type:String,maxlength:500},
 revokedAt:Date,revokedBy:String,revocationReason:{type:String,maxlength:1000},appeal:{type:appeal,default:undefined}
},options);
const moderationState=new mongoose.Schema({warningCount:{type:Number,default:0},banned:{type:Boolean,default:false},mutePermanent:{type:Boolean,default:false},muteUntil:Date,pendingAppeals:{type:Number,default:0}},options);
module.exports={moderationCase,moderationState};
