// Deliberately inert deployment entrypoint. No env flag, service-role client or browser hook enables it.
// Production authorization, approved budget implementation and restricted DB pool must be reviewed/wired first.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import {createResearchHandler} from './handler.ts';
Deno.serve(createResearchHandler({
 enabled:false,
 allowedOrigins:[],
 authorize:async()=>null,
 consumeBudget:async()=>false,
 persist:async()=>{throw Error('Research ingestion is not activated.');},
}));
