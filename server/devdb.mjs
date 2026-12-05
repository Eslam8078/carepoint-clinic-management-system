import { MongoMemoryReplSet } from 'mongodb-memory-server';
const r = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
console.log('URI=' + r.getUri('carepoint_dev'));
setInterval(()=>{},1e6);
