// (1.1.10) websing: the module flavor of index.js — <script type="module" src="websing/websing.js"> (or
// import('…/websing/websing.js')) defines window.MAPWebSing exactly as the classic loader does (index.js, the API is
// described there), at once when the module runs (no top-level await: the script's load event means it is there); the
// engine still loads only when something is asked of it.
import './here.js';
import './index.js';

export default typeof window !== 'undefined' ? window.MAPWebSing : undefined;
