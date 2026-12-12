import {analytics} from './analytics-gate.mjs';

export default {
  fetch(request) {
    return analytics(request);
  }
};
