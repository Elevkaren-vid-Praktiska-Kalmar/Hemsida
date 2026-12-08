const mongoose=require('mongoose');
const schema=new mongoose.Schema({
 title:{type:String,required:true,trim:true,maxlength:120},description:{type:String,default:'',trim:true,maxlength:1500},alt:{type:String,required:true,trim:true,maxlength:200},
 image:{type:Buffer,required:true,select:false},status:{type:String,enum:['draft','published'],default:'draft'},publishedAt:{type:Date,default:null},
},{timestamps:true});
schema.index({status:1,publishedAt:-1,_id:-1});
module.exports=mongoose.model('GalleryItem',schema);
