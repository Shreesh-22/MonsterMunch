import { TutorialAnimation, type TutorialSlotId } from './TutorialAnimation';
const SLOTS: TutorialSlotId[] = ['walk', 'find', 'teach', 'think'];
export class TutorialController {
 private anim:TutorialAnimation|null=null;
 private index=0;
 private panes:HTMLElement[];
 private steps:HTMLButtonElement[];
 private previous:HTMLButtonElement;
 private next:HTMLButtonElement;
 constructor(private el:HTMLElement, private finish:()=>void){
  this.panes=[...el.querySelectorAll<HTMLElement>('[data-tutorial-pane]')];
  this.steps=[...el.querySelectorAll<HTMLButtonElement>('.mmc-step')];
  const media=el.querySelector<HTMLElement>('.mmc-tutorial__media');if(media)this.anim=new TutorialAnimation(media);
  this.previous=el.querySelector('[data-action="prev"]')!;this.next=el.querySelector('[data-action="next"]')!;
  this.previous.addEventListener('click',()=>{if(this.index>0){this.index--;this.render();}});
  this.next.addEventListener('click',()=>{if(this.index===this.panes.length-1)this.finish();else{this.index++;this.render();}});
  this.reset();
 }
 reset():void{this.index=0;this.render();}
 private render():void{
  this.panes.forEach((p,i)=>p.hidden=i!==this.index);
  this.anim?.show(SLOTS[this.index]??'walk');
  this.steps.forEach((s,i)=>{s.disabled=true;s.classList.toggle('is-done',i<this.index);s.setAttribute('aria-current',i===this.index?'step':'false');});
  this.el.querySelector('.mmc-dots')!.innerHTML=this.panes.map((_,i)=>`<span class="mmc-dots__dot" aria-current="${i===this.index}" aria-hidden="true"></span>`).join('');
  this.previous.disabled=this.index===0;
  const final=this.index===this.panes.length-1;
  this.next.setAttribute('aria-label',final?'Finish':'Next step');
  this.next.innerHTML=final?'Finish':'<span aria-hidden="true">➜</span>';
  this.next.classList.toggle('mmc-tutorial-finish',final);
 }
}
