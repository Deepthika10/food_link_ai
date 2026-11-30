const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const TEST_DB_PATH = path.join(__dirname, 'test_recommendations.db');

test('Intelligent donation matching algorithm', async (t) => {
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);

  const { initDb, seedDb, getDb, closeDb } = require('../server/db');
  initDb(TEST_DB_PATH);
  seedDb();

  const matchingModule = require('../server/services/recommendations');
  const db = getDb();
  const ngo = db.prepare("SELECT id, name, organization_name FROM users WHERE role = 'ngo'").get();

  await t.test('1. Generates ranked recommendations for NGO based on 4 criteria', () => {
    const recs = matchingModule.getRecommendationsForNgo(ngo.id);
    assert.ok(Array.isArray(recs), 'Should return an array of recommendations');
    assert.ok(recs.length > 0, 'Should return at least 1 match');

    // Verify properties of recommendation
    const topMatch = recs[0];
    assert.ok(topMatch.donation_code);
    assert.ok(topMatch.food_type);
    assert.ok(topMatch.match_score >= 0 && topMatch.match_score <= 100);
    assert.ok(topMatch.score_breakdown, 'Should have score breakdown');
    assert.ok(topMatch.score_breakdown.location !== undefined);
    assert.ok(topMatch.score_breakdown.food_type !== undefined);
    assert.ok(topMatch.score_breakdown.quantity !== undefined);
    assert.ok(topMatch.score_breakdown.urgency !== undefined);
    assert.ok(topMatch.explanation, 'Should provide transparent match explanation');

    // Sorted descending by score
    for (let i = 0; i < recs.length - 1; i++) {
      assert.ok(recs[i].match_score >= recs[i + 1].match_score, 'Recommendations must be sorted descending by match score');
    }
  });

  await t.test('2. Only Available donations are recommended', () => {
    const recs = matchingModule.getRecommendationsForNgo(ngo.id);
    for (const r of recs) {
      assert.strictEqual(r.status, 'Available', 'Only available donations can be recommended');
    }
  });

  await t.test('3. Handles missing NGO requirements gracefully with fallback defaults', () => {
    // Test for a user without prior requirements
    const donor = db.prepare("SELECT id FROM users WHERE role = 'donor'").get();
    const fallbackRecs = matchingModule.getRecommendationsForNgo(donor.id);
    assert.ok(Array.isArray(fallbackRecs));
  });

  closeDb();
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
});
