import {CommonModule} from '@angular/common';
import {ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {posRequest} from './pos-api-client';

type Method='cash'|'card'|'sinpe'|'transfer';
type Amount=number|string;
interface Payment {id:number; amount:Amount; method:Method; reference:string; created_at:string; cash_movement_id:number|null; voided_at:string|null; void_reason:string|null;}
interface Account {id:number; creditor_name:string; original:Amount; paid:Amount; balance:Amount; reference:string; due_date:string|null; created_at:string; status:string; void_reason:string|null; payments:Payment[];}
interface PaymentDraft {key:string; amount:number|null; method:Method; fromRegister:boolean; reference:string;}

@Component({selector:'app-pos-payables',standalone:true,imports:[CommonModule,FormsModule],
  templateUrl:'./pos-payables.html',styleUrls:['./pos-credit.scss','./pos-payables.scss']})
export class PosPayables implements OnChanges,OnDestroy {
  @Input() api='';
  @Input() businessId=0;
  @Input() businessName='';
  @Input() hasRegister=false;
  @Output() changed=new EventEmitter<void>();
  data:{accounts:Account[];balance:Amount;overdue:Amount}={accounts:[],balance:0,overdue:0};
  debt=this.blankDebt();
  forms:Record<number,PaymentDraft>={};
  selectedId=0;query='';filter='pending';notice='';error='';busy=false;loading=false;
  receipt:Payment|null=null;receiptId=0;
  private loadVersion=0;private destroyed=false;
  constructor(private cd:ChangeDetectorRef){}
  blankDebt(){return {key:crypto.randomUUID(),name:'',amount:null as number|null,reference:'',due:''};}
  blankPayment():PaymentDraft{return {key:crypto.randomUUID(),amount:null,method:'cash',fromRegister:false,reference:''};}
  ngOnChanges(changes:SimpleChanges){
    if(changes['businessId']){
      this.loadVersion++;this.data={accounts:[],balance:0,overdue:0};this.debt=this.blankDebt();this.forms={};this.selectedId=0;
      this.receipt=null;this.receiptId=0;this.query='';this.filter='pending';this.notice='';this.error='';this.busy=false;this.loading=false;
      if(this.businessId)void this.load();
    }
  }
  ngOnDestroy(){this.destroyed=true;this.loadVersion++;}
  get selected(){return this.data.accounts.find(c=>c.id===this.selectedId);}
  get receiptAccount(){return this.data.accounts.find(c=>c.id===this.receiptId);}
  get pendingCount(){return this.data.accounts.filter(c=>+c.balance>0&&c.status!=='voided').length;}
  get accounts(){const q=this.query.trim().toLocaleLowerCase('es');return this.data.accounts.filter(c=>
    (this.filter==='all'||(this.filter==='pending'?+c.balance>0&&c.status!=='voided':c.status===this.filter))&&
    (!q||[c.creditor_name,c.reference,c.id].join(' ').toLocaleLowerCase('es').includes(q)));}
  money(v:any){return new Intl.NumberFormat('es-CR',{style:'currency',currency:'CRC'}).format(Number(v||0));}
  date(v:string|null|undefined){if(!v)return '—';const d=new Date(v.endsWith('Z')||/[+-]\d\d:\d\d$/.test(v)?v:v+'Z');return Number.isNaN(d.getTime())?'—':d.toLocaleString('es-CR',{timeZone:'America/Costa_Rica'});}
  due(v:string|null){return v?v.split('-').reverse().join('/'):'Sin fecha límite';}
  method(v:string){return ({cash:'Efectivo',card:'Tarjeta',sinpe:'SINPE',transfer:'Transferencia'} as Record<string,string>)[v]||v;}
  state(v:string){return ({pending:'Pendiente',partial:'Con abonos',paid:'Saldada',overdue:'Vencida',voided:'Anulada'} as Record<string,string>)[v]||v;}
  private path(t=''){return '/business/'+this.businessId+t;}
  private validAmount(n:any){const v=Number(n);return n!==null&&Number.isFinite(v)&&v>0&&v<=999999999&&Math.abs(v*100-Math.round(v*100))<.000001;}
  get validDebt(){return this.debt.name.trim().length>0&&this.debt.name.trim().length<=160&&this.validAmount(this.debt.amount)&&this.debt.reference.length<=100;}
  validPayment(c:Account){const p=this.forms[c.id];return !!p&&c.status!=='voided'&&this.validAmount(p.amount)&&Math.round(Number(p.amount)*100)<=Math.round(+c.balance*100)&&(!(p.method==='cash'&&p.fromRegister)||this.hasRegister);}
  select(c:Account){this.selectedId=c.id;this.forms[c.id]??=this.blankPayment();this.receipt=null;this.error='';this.notice='';}
  private accept(c:Account){
    const all=this.data.accounts.filter(a=>a.id!==c.id);
    all.push(c);all.sort((a,b)=>b.id-a.id);
    const sum=(items:Account[])=>items.reduce((n,a)=>n+Math.round(+a.balance*100),0)/100;
    this.data={accounts:all,balance:sum(all),overdue:sum(all.filter(a=>a.status==='overdue'))};
    this.forms[c.id]??=this.blankPayment();
    if(c.status==='paid'&&this.filter==='pending')this.filter='all';
  }
  async load(){
    const version=++this.loadVersion;this.loading=true;this.error='';
    try{
      const data=await posRequest(this.api,this.path('/payables'));
      if(this.destroyed||version!==this.loadVersion)return;
      for(const c of data.accounts)this.forms[c.id]??=this.blankPayment();
      this.data=data;
      if(!this.selected)this.selectedId=0;
    }catch(e:any){if(!this.destroyed&&version===this.loadVersion)this.error=e.message;}
    finally{if(!this.destroyed&&version===this.loadVersion){this.loading=false;this.cd.markForCheck();}}
  }
  private async action(fn:(active:()=>boolean)=>Promise<void>){
    if(this.busy||this.loading)return;
    const bid=this.businessId,active=()=>!this.destroyed&&this.businessId===bid;
    this.busy=true;this.error='';this.notice='';
    try{await fn(active);if(active())this.changed.emit();}
    catch(e:any){if(active())this.error=e.message||'No se pudo confirmar la operación.';}
    finally{if(active()){this.busy=false;this.cd.markForCheck();}}
  }
  async create(){
    if(!this.validDebt){this.error='Indicá a quién se le debe y un monto mayor que cero.';return;}
    const d=this.debt;
    await this.action(async active=>{
      const c:Account=await posRequest(this.api,this.path('/payables'),'POST',{request_key:d.key,creditor_name:d.name.trim(),original:Number(d.amount),reference:d.reference,due_date:d.due||null});
      if(!active())return;
      this.accept(c);this.debt=this.blankDebt();this.selectedId=c.id;this.filter='pending';this.query='';this.receipt=null;
      this.notice='Cuenta por pagar registrada. Podés agregar abonos cuando hagás un pago.';
    });
  }
  async pay(c:Account){
    if(!this.validPayment(c)){this.error='Revisá el monto, el saldo y si el dinero sale de la caja.';return;}
    const f=this.forms[c.id];
    await this.action(async active=>{
      const result=await posRequest(this.api,this.path('/payables/'+c.id+'/payments'),'POST',{
        request_key:f.key,amount:Number(f.amount),method:f.method,from_register:f.method==='cash'&&f.fromRegister,reference:f.reference});
      if(!active())return;
      this.accept(result.account);this.forms[c.id]=this.blankPayment();
      this.receipt=result.payment;this.receiptId=c.id;
      this.notice=+result.account.balance===0?'Abono registrado. Cuenta saldada.':'Abono registrado. Saldo actualizado.';
    });
  }
  async voidPayment(c:Account,p:Payment){
    const reason=prompt('Motivo de la corrección (solo si el abono se registró por error):')?.trim();
    if(!reason)return;
    await this.action(async active=>{
      const account=await posRequest(this.api,this.path('/payables/'+c.id+'/payments/'+p.id+'/void'),'POST',{reason});
      if(!active())return;this.accept(account);this.receipt=null;this.notice='Abono anulado. Se conserva el historial.';
    });
  }
  async voidAccount(c:Account){
    const reason=prompt('Motivo de anulación de la deuda:')?.trim();if(!reason)return;
    await this.action(async active=>{
      const account=await posRequest(this.api,this.path('/payables/'+c.id+'/void'),'POST',{reason});
      if(!active())return;this.accept(account);this.filter='all';this.receipt=null;this.notice='Cuenta anulada. Se conserva el historial.';
    });
  }
  showReceipt(c:Account,p:Payment){this.receiptId=c.id;this.receipt=p;}
  print(){
    const p=this.receipt,c=this.receiptAccount;if(!p||!c)return;
    const popup=window.open('','_blank','width=600,height=700');if(!popup){this.error='Permití la ventana de impresión.';return;}
    popup.document.title='Comprobante interno de abono';
    for(const line of [this.businessName||'System Lab POS','Comprobante interno de abono #'+p.id,'Cuenta por pagar #'+c.id+' · '+c.creditor_name,this.date(p.created_at),this.money(p.amount)+' · '+this.method(p.method),'Referencia: '+(p.reference||'Sin referencia'),'Saldo actual: '+this.money(c.balance),p.voided_at?'ANULADO: '+p.void_reason:'Abono registrado','Control interno. No es un comprobante emitido por el proveedor.']){
      const el=popup.document.createElement('p');el.textContent=line;popup.document.body.appendChild(el);
    }
    popup.focus();popup.print();
  }
}
