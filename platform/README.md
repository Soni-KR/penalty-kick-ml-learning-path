# PenaltyKick Lab

A React playground for the [complete penalty-kick pipeline](../notebooks/16_Complete_ML_Pipeline.ipynb). Enter a match situation to score a new kick, or replay three saved examples. All predictions run in the browser; the app needs neither a Python service nor a copy of the competition data.

In **Tactical Analysis**, switch between Radar, FIFA-style card, and PES-style map to see the same six stats: kicker form, keeper form, strong-foot usage, weak-foot usage, form gap, and foot advantage. Turn on the training medians to compare a kick with the training set.

## Run

From this directory, using Node.js 22.12+ and npm:

```sh
npm ci
npm run dev
```

To test the static release locally, run `npm run build` followed by `npm run preview`. The deployable folder is `dist/`. The model is a public asset in any published build, not a protected backend service.

## Which result does the model reproduce?

- **A new kick:** estimate its scoring probability. Call it a goal if that probability reaches the training-selected cutoff of 0.47.
- **Historical competition batch:** rank 6,000 kicks, predicting goals for the top half. This submission scored **0.95581 private / 0.94394 public**. The historical cutoff (about 0.148) belongs to that batch; it is not a general single-kick cutoff.

[penalty-model.json](public/model/penalty-model.json) contains the fitted preprocessing, selected features, CatBoost trees and decision metadata exported from Notebook 16 on Kaggle. The browser recomputes engineered features and evaluates the trees; it does not look up custom predictions. Its largest absolute probability difference from the archived predictions across all 6,000 IDs was 2.23e-16 or less. Both decision rules reproduced all labels.

## Verify or re-export

```sh
node --test model/predict.test.mjs
python model/verify-reference.py public/model/penalty-model.json PATH_TO_UNLABELED_TEST_CSV PATH_TO_ARCHIVED_PROBABILITIES_CSV
```

To reproduce the artifact, run the [complete pipeline](../notebooks/16_Complete_ML_Pipeline.ipynb) on Kaggle with the competition input attached. In the same kernel after its final fit, run the contents of [export_fitted.py](model/export_fitted.py). It checks both sets of archived decisions and the probabilities before writing the JSON. Copy the verified file to `public/model/penalty-model.json`.

## Credits

Controls: [React Bootstrap](https://react-bootstrap.github.io/) and [Bootstrap](https://getbootstrap.com/). Icons: [Lucide](https://lucide.dev/). Hero photo: [Voltmetro, Colombia–England, 2018](https://commons.wikimedia.org/wiki/File:FWC_2018_-_Round_of_16_-_COL_v_ENG_-_Photo_098.jpg), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); the cropped, tinted presentation of the photo uses the same license. The photograph illustrates the sport; it is not an input to the model.
