# Regression Checks

## Scope
- Script normalizer fixed fixtures
- English long-title render sanity check

## Commands
- `npm run regression:normalizer`
- `npm run regression:title-layout`
- `npm run regression`

## Manual Acceptance
1. Run `npm run regression:normalizer`
   - Expect all fixtures to print `PASS`
   - Review [normalizer-regression-report.json](/Users/hx7/反重力项目。/remotion-demo/regression/normalizer-regression-report.json) if anything fails
2. Run `npm run regression:title-layout`
   - Expect a still image to be rendered to `.pipeline-temp/regression/title-layout-check.png`
3. Open the still image
   - Confirm the English title wraps into 2-3 lines
   - Confirm there is no premature ellipsis
   - Confirm title stays inside the card bounds
4. Optional end-to-end smoke check
   - Run one English markdown sample through the UI in `preview` mode
   - Verify no `**`, `#`, bullet markers, or raw labels appear in the video text

## Fixture Coverage
- Chinese transcript
- Chinese tagged script with `【正文】` / `【结论】`
- English markdown script
- English outline
- English long title
- Mixed-language structured script
