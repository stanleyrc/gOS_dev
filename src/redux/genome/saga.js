import { all, takeEvery, put, call, select } from "redux-saga/effects";
import axios from "axios";
import actions from "./actions";
import { dataToGenome } from "../../helpers/utility";
import { getCurrentState } from "./selectors";
import { getCancelToken } from "../../helpers/cancelToken";
import { tryGet } from "../singleCell/loaders";
import {
  isMissingDataError,
} from "../../helpers/dataAvailability";

function* fetchData(action) {
  const currentState = yield select(getCurrentState);
  const { dataset, chromoBins } = currentState.Settings;
  const { id } = currentState.CaseReport;
  const filePath = `${dataset.dataPath}${id}/complex.json`;
  try {
    // brief 66: tryGet also resolves a cell's graph from the dataset's graph bundles when the web copy has no
    // per-cell complex.json
    const r = yield call(tryGet, filePath, { cancelToken: getCancelToken() });
    if (r.status === "missing") {
      yield put({ type: actions.FETCH_GENOME_DATA_MISSING });
      return;
    }
    if (r.status === "error") throw r.error;

    let data = r.data || {
      settings: {},
      intervals: [],
      connections: [],
      intervalBins: {},
      frameConnections: [],
    };

    yield put({
      type: actions.FETCH_GENOME_DATA_SUCCESS,
      data: dataToGenome(data, chromoBins),
    });
  } catch (error) {
    if (axios.isCancel(error)) {
      console.log(
        `fetch ${dataset.dataPath}${id}/complex.json request canceled`,
        error.message
      );
    } else if (isMissingDataError(error)) {
      yield put({
        type: actions.FETCH_GENOME_DATA_MISSING,
      });
    } else {
      yield put({
        type: actions.FETCH_GENOME_DATA_FAILED,
        error,
      });
    }
  }
}

function* actionWatcher() {
  yield takeEvery(actions.FETCH_GENOME_DATA_REQUEST, fetchData);
}
export default function* rootSaga() {
  yield all([actionWatcher()]);
}
