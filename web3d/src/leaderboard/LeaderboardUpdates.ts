/** One non-overlapping refresh loop. Hidden tabs pause reads; writes retry with their own backoff. */
export class LeaderboardUpdates {
 private timer:ReturnType<typeof setInterval>|null=null;
 private busy=false;
 constructor(private retry:()=>Promise<void>,private visible:()=>boolean,private refresh:()=>Promise<void>,private interval=15000){}
 async tick(){if(this.busy)return;this.busy=true;try{await this.retry();if(this.visible())await this.refresh();}finally{this.busy=false;}}
 start(){if(!this.timer)this.timer=setInterval(()=>void this.tick().catch(()=>{}),this.interval);}
 dispose(){if(this.timer)clearInterval(this.timer);this.timer=null;}
}
