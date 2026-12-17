const { getSentryExpoConfig } = require('@sentry/react-native/metro'); // Expo's config plus source map IDs

const config = getSentryExpoConfig(__dirname);
config.resolver.sourceExts.push('sql'); // Drizzle migrations

module.exports = config;
