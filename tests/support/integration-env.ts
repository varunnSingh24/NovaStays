// Integration tests: the app's own `db` client must talk to the disposable test
// database, never the development one.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
