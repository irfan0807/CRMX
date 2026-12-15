from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from app.config import settings

client = AsyncIOMotorClient(
    settings.mongodb_uri,
    maxPoolSize=20,
    serverSelectionTimeoutMS=5000,
)


def get_database() -> AsyncIOMotorDatabase:
    """The database named in MONGODB_URI (defaults to 'supercrm')."""
    return client.get_default_database(default="supercrm")


async def get_db() -> AsyncIOMotorDatabase:
    """FastAPI dependency returning the MongoDB database handle."""
    return get_database()
