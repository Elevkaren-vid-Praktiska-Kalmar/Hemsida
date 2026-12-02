// Netlify Function som kör hela backend-API:t (Express + MongoDB)
const serverless = require('serverless-http');
const create = require('../../app');

const handler = serverless(create({ withSite: false }), { binary: ['image/*'] });

exports.handler = async (event, context) => {
  context.callbackWaitsForEmptyEventLoop = false; // återanvänd databasanslutningen
  const prefix = '/.netlify/functions/api';
  if (event.path.startsWith(prefix)) event.path = '/api' + event.path.slice(prefix.length);
  return handler(event, context);
};
