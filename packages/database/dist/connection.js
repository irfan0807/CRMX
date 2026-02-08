"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.mongoose = void 0;
exports.connectDB = connectDB;
exports.disconnectDB = disconnectDB;
const mongoose_1 = __importDefault(require("mongoose"));
exports.mongoose = mongoose_1.default;
const MONGODB_URI = 'mongodb+srv://irfan:123456seven@cluster0.fvab2fw.mongodb.net/?appName=Cluster0';
let isConnected = false;
async function connectDB() {
    if (isConnected) {
        return mongoose_1.default;
    }
    try {
        const db = await mongoose_1.default.connect(MONGODB_URI);
        isConnected = true;
        console.log('✅ MongoDB connected successfully');
        return db;
    }
    catch (error) {
        console.error('❌ MongoDB connection error:', error);
        throw error;
    }
}
async function disconnectDB() {
    if (!isConnected)
        return;
    await mongoose_1.default.disconnect();
    isConnected = false;
    console.log('MongoDB disconnected');
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29ubmVjdGlvbi5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uL3NyYy9jb25uZWN0aW9uLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7OztBQU1BLDhCQWNDO0FBRUQsb0NBTUM7QUE1QkQsd0RBQWdDO0FBOEJ2QixtQkE5QkYsa0JBQVEsQ0E4QkU7QUE1QmpCLE1BQU0sV0FBVyxHQUFHLGdGQUFnRixDQUFDO0FBRXJHLElBQUksV0FBVyxHQUFHLEtBQUssQ0FBQztBQUVqQixLQUFLLFVBQVUsU0FBUztJQUM3QixJQUFJLFdBQVcsRUFBRSxDQUFDO1FBQ2hCLE9BQU8sa0JBQVEsQ0FBQztJQUNsQixDQUFDO0lBRUQsSUFBSSxDQUFDO1FBQ0gsTUFBTSxFQUFFLEdBQUcsTUFBTSxrQkFBUSxDQUFDLE9BQU8sQ0FBQyxXQUFXLENBQUMsQ0FBQztRQUMvQyxXQUFXLEdBQUcsSUFBSSxDQUFDO1FBQ25CLE9BQU8sQ0FBQyxHQUFHLENBQUMsa0NBQWtDLENBQUMsQ0FBQztRQUNoRCxPQUFPLEVBQUUsQ0FBQztJQUNaLENBQUM7SUFBQyxPQUFPLEtBQUssRUFBRSxDQUFDO1FBQ2YsT0FBTyxDQUFDLEtBQUssQ0FBQyw2QkFBNkIsRUFBRSxLQUFLLENBQUMsQ0FBQztRQUNwRCxNQUFNLEtBQUssQ0FBQztJQUNkLENBQUM7QUFDSCxDQUFDO0FBRU0sS0FBSyxVQUFVLFlBQVk7SUFDaEMsSUFBSSxDQUFDLFdBQVc7UUFBRSxPQUFPO0lBRXpCLE1BQU0sa0JBQVEsQ0FBQyxVQUFVLEVBQUUsQ0FBQztJQUM1QixXQUFXLEdBQUcsS0FBSyxDQUFDO0lBQ3BCLE9BQU8sQ0FBQyxHQUFHLENBQUMsc0JBQXNCLENBQUMsQ0FBQztBQUN0QyxDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IG1vbmdvb3NlIGZyb20gJ21vbmdvb3NlJztcblxuY29uc3QgTU9OR09EQl9VUkkgPSAnbW9uZ29kYitzcnY6Ly9pcmZhbjoxMjM0NTZzZXZlbkBjbHVzdGVyMC5mdmFiMmZ3Lm1vbmdvZGIubmV0Lz9hcHBOYW1lPUNsdXN0ZXIwJztcblxubGV0IGlzQ29ubmVjdGVkID0gZmFsc2U7XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBjb25uZWN0REIoKTogUHJvbWlzZTx0eXBlb2YgbW9uZ29vc2U+IHtcbiAgaWYgKGlzQ29ubmVjdGVkKSB7XG4gICAgcmV0dXJuIG1vbmdvb3NlO1xuICB9XG5cbiAgdHJ5IHtcbiAgICBjb25zdCBkYiA9IGF3YWl0IG1vbmdvb3NlLmNvbm5lY3QoTU9OR09EQl9VUkkpO1xuICAgIGlzQ29ubmVjdGVkID0gdHJ1ZTtcbiAgICBjb25zb2xlLmxvZygn4pyFIE1vbmdvREIgY29ubmVjdGVkIHN1Y2Nlc3NmdWxseScpO1xuICAgIHJldHVybiBkYjtcbiAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICBjb25zb2xlLmVycm9yKCfinYwgTW9uZ29EQiBjb25uZWN0aW9uIGVycm9yOicsIGVycm9yKTtcbiAgICB0aHJvdyBlcnJvcjtcbiAgfVxufVxuXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gZGlzY29ubmVjdERCKCk6IFByb21pc2U8dm9pZD4ge1xuICBpZiAoIWlzQ29ubmVjdGVkKSByZXR1cm47XG4gIFxuICBhd2FpdCBtb25nb29zZS5kaXNjb25uZWN0KCk7XG4gIGlzQ29ubmVjdGVkID0gZmFsc2U7XG4gIGNvbnNvbGUubG9nKCdNb25nb0RCIGRpc2Nvbm5lY3RlZCcpO1xufVxuXG5leHBvcnQgeyBtb25nb29zZSB9O1xuIl19