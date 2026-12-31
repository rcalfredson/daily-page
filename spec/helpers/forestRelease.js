// Explicit synthetic principals for the in-process service and route fixtures.
// Never inherit a developer's real account list in the Jasmine process.
process.env.FOREST_RELEASE_STAGE = 'development';
process.env.FOREST_DEVELOPMENT_OWNER_IDS = [
  '507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012', '0123456789abcdef01234567'
].join(',');
