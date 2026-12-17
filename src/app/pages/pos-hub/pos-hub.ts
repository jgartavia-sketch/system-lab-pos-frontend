import { Component, ChangeDetectorRef, HostListener, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { groupOrderDays, OrderDay, posDate, posDay, stepQuantity } from './pos-order-groups';
import { PosDashboard } from './pos-dashboard';
import { PosFinances } from './pos-finances';
import { PosZenit } from './pos-zenit';
import { PosCredit } from './pos-credit';
import { PosPayables } from './pos-payables';
import { PosConnect } from './pos-connect';
import { appointmentOverview, AppointmentDay } from './pos-appointments';
import { PrintAgentService } from '../../services/print-agent.service';
import { BillCustomer, PosCustomerPicker } from './pos-customer-picker';
import { PosSplitBill } from './pos-split-bill';

@Component({
  selector:'app-pos-hub',
  standalone:true,
  imports:[CommonModule,FormsModule,RouterLink,PosDashboard,PosFinances,PosConnect,PosCredit,PosPayables,PosZenit,PosCustomerPicker,PosSplitBill],
  templateUrl:'./pos-hub.html',
  styleUrls:['./pos-hub.scss','./pos-print.scss']
})
export class PosHub implements OnInit, OnDestroy {
  modes=[{id:'restaurante',name:'Restaurante',icon:'01',copy:'Mesas, comandas, cocina y venta rápida.'},{id:'heladeria',name:'Heladería',icon:'02',copy:'Mostrador, productos, pedidos y existencias.'},{id:'supermercado',name:'Supermercado',icon:'03',copy:'Venta por código, inventario y control de caja.'},{id:'taller',name:'Taller mecánico',icon:'04',copy:'Órdenes de trabajo, repuestos, servicios y citas.'},{id:'salon',name:'Salón de belleza',icon:'05',copy:'Servicios, productos, clientes y agenda.'}];
  tabs=[['dashboard','Resumen'],['sale','Nueva venta'],['orders','Pedidos'],['kitchen','Cocina'],['products','Productos'],['inventory','Inventario'],['customers','Clientes'],['cash','Caja'],['finances','Ingresos y gastos'],['credit','Cuentas por cobrar'],['payables','Cuentas por pagar'],['reports','Reportes'],['appointments','Agenda'],['team','Mi equipo'],['audit','Autorizaciones'],['account','Mi cuenta']];
  api='https://system-lab-pos-backend.onrender.com/pos-api';
  mode=''; token=sessionStorage.getItem('systemlab-pos-token')||''; account:any=null; businesses:any[]=[]; bid=0; data:any=null; tab='dashboard';
  error=''; notice=''; busy=false; booting=true; loginEmail=''; loginPassword=''; search=''; category='';
  cartKey=crypto.randomUUID(); cart:any[]=[]; label='Mostrador'; tableNumber:any=null; customerId:any=null; notes=''; discount=0; editingOrder=0; editingRevision=0;
  product:any=this.blankProduct(); productId=0; customer:any={name:'',phone:'',email:''}; customerEdit=0;
  stockForm:any={request_key:crypto.randomUUID(),product_id:0,kind:'entry',quantity:0,reason:''}; cashAmount=0; cashForm:any={kind:'expense',amount:0,reason:''};
  paymentOrder:any=null; invoiceNumber=''; method='cash'; received=0; receipt:any=null;
  creditKey=crypto.randomUUID();creditInitial=0;creditMethod='cash';creditReference='';creditDue='';creditOrderId=0;
  creditChoice:'full'|'partial'='full';paymentReviewNotice='';
  saleQuickName='';saleQuickPhone='';paymentQuickName='';paymentQuickPhone='';
  private quickCustomerAttempt:{bid:number;name:string;phone:string;knownIds:number[]}|null=null;
  saleMethod='';saleCash:number|null=null;saleCreditChoice:'full'|'partial'='full';saleInitial:number|null=null;saleCreditMethod='cash';saleDue='';saleCreditReference='';saleInvoice='';
  readonly saleMethods=[{id:'cash',label:'Efectivo'},{id:'card',label:'Tarjeta'},{id:'sinpe',label:'SINPE'},{id:'credit',label:'A crédito'},{id:'transfer',label:'Transferencia'}];
  tableSession:string|null=null;tablePanel=0;tablePanelSession:string|null=null;splitOrder:any=null;
  cartCustomer:BillCustomer={customer_id:null,loyalty_code:null};
  paymentCustomer:BillCustomer={customer_id:null,loyalty_code:null};
  start=this.today(); end=this.today(); report:any=null;
  appointment:any={customer_id:0,title:'',at:'',status:'pending',notes:''}; appointmentId=0;
  orderDays:OrderDay[]=[]; kitchenDays:OrderDay[]=[]; openedDays:Record<string,boolean>={}; dashboardRevision='';
  team:any=null; staff:any={name:'',email:'',password:'',role:'waiter',can_pay:true}; staffEdit:any=null; staffPassword=''; linkStaff=0; linkRole='waiter'; linkPay=true;
  auditRows:any[]=[]; pinPassword=''; pinCode=''; approvalEmail=''; approvalPin=''; adjustmentReason=''; comanda:any=null; menuOpen=false; basketVisible=false;
  roles=[{id:'admin',name:'Administrador'},{id:'cashier',name:'Cajero'},{id:'waiter',name:'Salonero'},{id:'kitchen',name:'Cocina'}];
  sourceChannel='pos'; fulfillment='dine_in'; externalOrderId='';
  currentPassword=''; nextPassword=''; private poll:any; private params:any;
  printAgentUrl=''; printAgentKey=''; printAgentChecking=false;

  constructor(private route:ActivatedRoute,private router:Router,private cd:ChangeDetectorRef,public printAgent:PrintAgentService){}

  today(){return posDay(new Date());}
  get simpleSale(){return ['salon','taller','supermercado'].includes(this.mode);}
  get directTotal(){return Math.round(this.estimatedTotal*100)/100;}
  get directReceived(){return this.saleCash===null?this.directTotal:Number(this.saleCash);}
  get directInitial(){return this.saleCreditChoice==='full'?0:Number(this.saleInitial);}
  get directBalance(){return Math.round((this.directTotal-this.directInitial)*100)/100;}
  get salePaymentOptions(){return this.saleMethods.filter(m=>m.id!=='credit'||this.rights.manage);}
  get directStockIssue(){
    for(const i of this.cart){
      const p=this.data?.products?.find((item:any)=>item.id===i.product_id);
      if(!p||!p.active)return 'Un artículo ya no está disponible: '+i.name;
      if(p.track_stock&&Number(i.quantity)>Number(p.stock))return 'Existencias insuficientes: '+i.name;
    }
    return '';
  }
  canDirectAdd(p:any){return !this.busy&&p.active&&(!p.track_stock||Number(p.stock)>Number(this.cart.find(i=>i.product_id===p.id)?.quantity||0));}
  private cleanQuickName(value:string){return String(value||'').trim().replace(/\s+/g,' ');}
  private quickNameKey(value:string){return this.cleanQuickName(value).normalize('NFKC').toLocaleLowerCase('es');}
  validQuickIdentity(name:string,phone:string){
    const clean=this.cleanQuickName(name);return clean.length>0&&clean.length<=160&&String(phone||'').trim().length<=40;
  }
  quickMatches(name:string){
    const key=this.quickNameKey(name);
    return key?(this.data?.customers||[]).filter((c:any)=>this.quickNameKey(c.name)===key).slice(0,6):[];
  }
  selectQuickExisting(c:any,target:'sale'|'payment'){
    const selected:BillCustomer={customer_id:c.id,loyalty_code:this.data?.loyalty&&c.remote_id?c.remote_id:null,loyalty_name:c.name};
    if(target==='sale')this.setCartCustomer(selected);else if(!this.paymentOrder?.external_id)this.setPaymentCustomer(selected);
  }
  setPaymentCustomer(customer:BillCustomer){
    this.paymentCustomer=customer;
    if(customer.customer_id){this.paymentQuickName='';this.paymentQuickPhone='';this.quickCustomerAttempt=null;}
  }
  private async createQuickCreditCustomer(name:string,phone:string):Promise<BillCustomer>{
    if(!this.validQuickIdentity(name,phone))throw Error('Escribí un nombre válido para identificar la cuenta por cobrar.');
    const bid=this.bid,clean=this.cleanQuickName(name),contact=String(phone||'').trim();
    // If the previous POST had an uncertain response, refresh before retrying.
    // Never automatically merge customers who merely share a name.
    const attempt=this.quickCustomerAttempt;
    if(attempt?.bid===bid&&this.quickNameKey(attempt.name)===this.quickNameKey(clean)&&attempt.phone===contact){
      await this.refresh();
      if(this.bid!==bid||!this.data)throw Error('El negocio cambió. Revisá la venta.');
      const found=(this.data.customers||[]).some((c:any)=>!attempt.knownIds.includes(Number(c.id))&&this.quickNameKey(c.name)===this.quickNameKey(clean)&&String(c.phone||'').trim()===contact);
      if(found)throw Error('Apareció un cliente con ese nombre después del intento anterior. Seleccioná su ficha antes de continuar; si es otra persona, agregá un teléfono para distinguirla.');
    }
    this.quickCustomerAttempt={bid,name:clean,phone:contact,knownIds:(this.data?.customers||[]).map((c:any)=>Number(c.id))};
    try{
      const customer=await this.request(this.path('/customers'),'POST',{name:clean,phone:contact,email:''});
      if(this.bid!==bid||!this.data)throw Error('El negocio cambió antes de confirmar el cliente.');
      if(!Number.isSafeInteger(Number(customer?.id))||Number(customer.id)<=0)throw Error('El servidor no devolvió el identificador del cliente.');
      const id=Number(customer.id);
      this.data.customers=[...(this.data.customers||[]).filter((c:any)=>Number(c.id)!==id),{...customer,id}];
      this.quickCustomerAttempt=null;
      return {customer_id:id,loyalty_code:null,loyalty_name:customer.name||clean};
    }catch(e:any){
      if(this.bid===bid&&this.data){try{await this.refresh();}catch{}}
      throw Error('No se pudo confirmar el cliente nuevo. Revisá si aparece en la lista antes de reintentar. '+(e.message||''));
    }
  }
  private validMoney(value:number){return Number.isFinite(value)&&value>=0&&Math.abs(value*100-Math.round(value*100))<.000001;}
  get directReady(){
    if(!this.rights.pay||!this.data?.register||!this.cart.length||this.busy||this.paymentOrder||!this.salePaymentOptions.some(m=>m.id===this.saleMethod))return false;
    if(this.directStockIssue||this.cart.some(i=>!Number.isFinite(+i.quantity)||+i.quantity<=0||+i.quantity>999999||!this.validMoney(+i.price))||!this.validMoney(this.directTotal))return false;
    if(this.needsApproval&&(this.adjustmentReason.trim().length<3||(!this.rights.manage&&(!this.approvalEmail.trim()||!this.approvalPin))))return false;
    if(this.saleMethod==='cash')return this.validMoney(this.directReceived)&&this.directReceived>=this.directTotal;
    if(this.saleMethod==='credit')return this.rights.manage&&(!!this.cartCustomer.customer_id||(!this.externalOrderId&&this.validQuickIdentity(this.saleQuickName,this.saleQuickPhone)))&&this.directTotal>0&&this.validMoney(this.directInitial)&&this.directBalance>0&&(this.saleCreditChoice==='full'||(this.saleInitial!==null&&this.directInitial>0))&&(!this.saleDue||this.saleDue>=this.today());
    return true;
  }
  selectSaleMethod(method:string){if(this.salePaymentOptions.some(m=>m.id===method))this.saleMethod=method;}
  chooseSaleCredit(choice:'full'|'partial'){if(this.saleCreditChoice!==choice){this.saleCreditChoice=choice;this.saleInitial=null;}}
  chooseCredit(choice:'full'|'partial'){if(this.creditChoice!==choice||choice==='full'){this.creditChoice=choice;this.creditInitial=0;}}
  resetDirectSale(){this.saleQuickName='';this.saleQuickPhone='';this.saleMethod='';this.saleCash=null;this.saleCreditChoice='full';this.saleInitial=null;this.saleCreditMethod='cash';this.saleDue='';this.saleCreditReference='';this.saleInvoice='';}
  async submitDirectSale(){
    if(this.busy)return;
    if(!this.directReady){this.error='Revisá los artículos, la caja y la forma de pago antes de registrar la venta.';return;}
    if(this.saleMethod==='credit'&&!this.cartCustomer.customer_id){
      await this.run(async()=>{this.setCartCustomer(await this.createQuickCreditCustomer(this.saleQuickName,this.saleQuickPhone));});
      if(!this.cartCustomer.customer_id||!this.directReady)return;
    }
    // Preserve the chosen payment before saveOrder clears the draft. The existing
    // order and credit identifiers remain the retry boundary after server confirmation.
    const draft={method:this.saleMethod,received:this.saleMethod==='cash'?this.directReceived:this.directTotal,total:this.directTotal,choice:this.saleCreditChoice,initial:this.directInitial,creditMethod:this.saleCreditMethod,due:this.saleDue,reference:this.saleCreditReference,invoice:this.saleInvoice};
    await this.saveOrder(true);
    if(!this.paymentOrder)return;
    this.method=draft.method;this.received=draft.received;this.creditChoice=draft.choice;this.creditInitial=draft.initial;this.creditMethod=draft.creditMethod;this.creditDue=draft.due;this.creditReference=draft.reference;
    if(draft.invoice.trim())this.invoiceNumber=draft.invoice;
    this.tab='sale';
    if(Math.round(Number(this.paymentOrder.total)*100)!==Math.round(draft.total*100)){
      this.paymentReviewNotice='El total confirmado por el servidor es distinto al estimado. Revisá el importe antes de confirmar el cobro.';this.notice=this.paymentReviewNotice;
      this.cd.detectChanges();return;
    }
    await this.pay();
  }
  closePayment(){const id=this.paymentOrder?.id;this.paymentOrder=null;if(id&&this.simpleSale){this.notice='Consultá el estado de la venta #'+id+' en Ventas y pendientes antes de volver a cobrarla.';}}
  get preparationCatalog(){return ['restaurante','heladeria'].includes(this.mode);}
  get serviceCatalog(){return ['salon','taller'].includes(this.mode);}
  get linkedCatalog(){return this.data?.connect?.provider==='zenit';}
  isCatalogService(p:any){return this.serviceCatalog&&(this.linkedCatalog&&p.remote_kind? p.remote_kind==='service':!p.track_stock);}
  get serviceItem(){return this.isCatalogService((this.linkedCatalog&&this.productId?this.data?.products?.find((p:any)=>p.id===this.productId):null)||this.product);}
  get itemLabel(){return this.serviceItem?'servicio':'producto';}
  get autoProductCode(){return this.serviceCatalog&&!this.linkedCatalog&&!this.productId;}
  get stockProducts(){return (this.data?.products||[]).filter((p:any)=>p.track_stock);}
  blankProduct(){return {name:'',category:'General',sku:'',price:0,cost:0,tax_rate:0,minimum:0,track_stock:!this.serviceCatalog,active:true,packaging_fee:0,cost_known:true,print_station:this.preparationCatalog?'kitchen':'none'};}
  resetProduct(){this.product=this.blankProduct();this.productId=0;}
  activationToken=location.hash.startsWith('#activate=')?location.hash.slice(10):''; activationPassword=''; activationConfirm='';
  async activate(){await this.run(async()=>{if(this.activationPassword!==this.activationConfirm)throw Error('Las contraseñas no coinciden.');const activated=await this.request('/auth/activate','POST',{token:this.activationToken,password:this.activationPassword});this.loginEmail=activated.email||'';this.token='';this.account=null;this.bid=0;this.data=null;sessionStorage.removeItem('systemlab-pos-token');this.activationToken='';this.activationPassword='';this.activationConfirm='';this.notice='Cuenta activada. Ya podés iniciar sesión.';});}
  ngOnInit(){if(this.activationToken)history.replaceState(null,'',location.pathname); this.printAgentUrl=this.printAgent.url;this.printAgentKey=this.printAgent.apiKey;void this.refreshPrintAgent();this.params=this.route.paramMap.subscribe(p=>{this.mode=p.get('mode')||'';this.tab='dashboard';this.bid=0;this.data=null;this.resetProduct();this.resetCart();void this.initialize();});this.poll=setInterval(()=>{if(this.bid&&!this.busy&&['kitchen','orders','dashboard','appointments'].includes(this.tab))void this.refresh().catch((e:any)=>{this.error=e.message;this.cd.detectChanges();});},5000);}
  ngOnDestroy(){clearInterval(this.poll);this.params?.unsubscribe();}

  async request(path:string,method='GET',body?:any){
    const ctl=new AbortController();const timeout=setTimeout(()=>ctl.abort(),45000);
    try{
      const r=await fetch(this.api+path,{method,headers:{'Content-Type':'application/json',...(this.token?{Authorization:'Bearer '+this.token}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:ctl.signal});
      const raw=await r.text();let result:any;try{result=JSON.parse(raw);}catch{throw Error(r.status>=500?'El servidor no pudo completar la operación. Reintentá en unos segundos.':'Respuesta inesperada del servidor.');}
      if(!r.ok){if(r.status===403&&path.endsWith('/state')){this.businesses=this.businesses.filter(b=>b.id!==this.bid);this.bid=0;this.data=null;this.paymentOrder=null;this.receipt=null;this.comanda=null;this.tablePanel=0;this.splitOrder=null;this.resetCart();}if(r.status===401){this.token='';this.account=null;this.data=null;this.bid=0;this.resetCart();this.paymentOrder=null;this.receipt=null;this.comanda=null;this.tablePanel=0;this.splitOrder=null;sessionStorage.removeItem('systemlab-pos-token');}throw Error(typeof result.detail==='string'?result.detail:'Revisá los campos: hay un valor inválido.');}
      return result;
    }catch(e:any){if(e.name==='AbortError')throw Error('El servidor tardó en responder. Esperá unos segundos y reintentá.');throw e;}
    finally{clearTimeout(timeout);}
  }

  async run(action:()=>Promise<void>){if(this.busy)return;this.busy=true;this.error='';this.notice='';try{await action();}catch(e:any){this.error=e.message||'No se pudo completar la operación.';}finally{this.busy=false;this.cd.detectChanges();}}
  async initialize(){this.booting=true;await this.run(async()=>{if(this.token){const r=await this.request('/auth/me');this.account=r.account;this.businesses=r.businesses;}});this.booting=false;this.cd.detectChanges();}
  async login(){await this.run(async()=>{const r=await this.request('/auth/login','POST',{email:this.loginEmail,password:this.loginPassword});this.token=r.token;sessionStorage.setItem('systemlab-pos-token',this.token);this.loginPassword='';const me=await this.request('/auth/me');this.account=me.account;this.businesses=me.businesses;});}
  async logout(){await this.run(async()=>{try{await this.request('/auth/logout','POST');}finally{this.token='';this.account=null;this.bid=0;this.data=null;this.resetCart();this.paymentOrder=null;this.receipt=null;this.comanda=null;this.tablePanel=0;this.splitOrder=null;sessionStorage.removeItem('systemlab-pos-token');}});}
  get modeName(){return this.modes.find(m=>m.id===this.mode)?.name||'POS';}
  get validMode(){return this.modes.some(m=>m.id===this.mode);}
  get available(){return this.businesses.filter(b=>!this.mode||b.mode===this.mode||b.setup_complete===false);}
  get products(){return (this.data?.products||[]).filter((p:any)=>p.active&&(!this.category||p.category===this.category)&&(!this.search||(p.name+' '+p.sku).toLowerCase().includes(this.search.toLowerCase())));}
  get categories():string[]{return [...new Set<string>((this.data?.products||[]).map((p:any)=>p.category))];}
  get printStations(){return this.printAgent.stationOptions();}
  printStationName(key:string){return key==='none'?'No imprimir':this.printStations.find(station=>station.key===key)?.label||key;}
  get kitchenOrders(){return (this.data?.orders||[]).filter((o:any)=>['queued','preparing','ready'].includes(o.kitchen_status));}
  get pending(){return (this.data?.orders||[]).filter((o:any)=>['open','queued','preparing','ready'].includes(o.status));}
  get lowStock(){return (this.data?.products||[]).filter((p:any)=>p.active&&p.track_stock&&+p.stock<=+p.minimum);}
  get activeProductCount(){return (this.data?.products||[]).filter((p:any)=>p.active).length;}
  get tables(){return Array.from({length:this.data?.business?.tables||0},(_,i)=>i+1);}
  get rights():any{return this.data?.permissions||{};}
  get visibleTabs(){return this.tabs.filter(t=>{
    if(t[0]==='kitchen')return ['restaurante','heladeria'].includes(this.mode);
    if(['products','inventory','reports','audit','finances','credit','payables'].includes(t[0]))return this.rights.manage;
    if(t[0]==='team')return this.rights.team;
    if(t[0]==='cash')return this.rights.cash;
    if(['sale','customers','appointments'].includes(t[0]))return this.rights.sell;
    return true;
  }).map(t=>t[0]==='dashboard'&&this.rights.manage?['dashboard','Panel administrativo']:t[0]==='appointments'&&this.tableReservations?['appointments','Reservaciones']:t[0]==='products'&&this.serviceCatalog?['products','Productos y servicios']:t[0]==='orders'&&this.simpleSale?['orders','Ventas y pendientes']:t);}
  get tableReservations(){return this.mode==='restaurante';}
  get agenda(){return appointmentOverview(this.data?.appointments||[],this.today());}
  appointmentTime(value:string){return posDate(value).toLocaleTimeString('es-CR',{timeZone:'America/Costa_Rica',hour:'2-digit',minute:'2-digit'});}
  appointmentStatus(value:string){return ({pending:'Por confirmar',confirmed:'Confirmada',completed:'Completada',cancelled:'Cancelada'} as Record<string,string>)[value]||this.status(value);}
  trackAppointmentDay(_index:number,group:AppointmentDay){return group.day;}
  auditName(action:string){return ({price_approval:'Ajuste autorizado',staff_created:'Empleado creado',staff_access:'Permisos actualizados',staff_removed:'Acceso retirado',pin_changed:'Código actualizado',staff_password:'Contraseña restablecida',credit_sale:'Venta a crédito',credit_payment:'Abono recibido',credit_payment_void:'Abono anulado',credit_void:'Crédito anulado',payable_created:'Cuenta por pagar registrada',payable_payment:'Abono a deuda',payable_payment_void:'Abono a deuda anulado',payable_void:'Cuenta por pagar anulada'} as Record<string,string>)[action]||action;}
  roleName(role:string){return role==='owner'?'Dueño':this.roles.find(r=>r.id===role)?.name||role;}
  get needsApproval(){return this.discount>0||this.cart.some(i=>+i.price!==+(this.data?.products.find((p:any)=>p.id===i.product_id)?.price??i.price));}
  canCancel(o:any){return this.rights.manage||(!o.split_parent_id&&this.rights.sell&&o.status==='open'&&o.account_id===this.account.id);}
  changeBusiness(){if(this.cart.length&&!confirm('¿Descartar el pedido sin guardar y cambiar de local?'))return;this.resetCart();this.bid=0;this.data=null;this.paymentOrder=null;this.receipt=null;this.comanda=null;this.tablePanel=0;this.splitOrder=null;this.tab='dashboard';this.menuOpen=false;void this.initialize();}
  @HostListener('window:scroll') onScroll(){const r=document.getElementById('pos-basket')?.getBoundingClientRect();this.basketVisible=!!r&&r.top<innerHeight*.65&&r.bottom>100;}
  jumpToCart(){this.basketVisible=true;document.getElementById('pos-basket')?.scrollIntoView({behavior:'smooth',block:'start'});}

  get subtotal(){return this.cart.reduce((v,i)=>v+Math.round(+i.price*+i.quantity*100)/100,0);}
  get estimatedTotal(){const sub=this.subtotal;return this.packagingTotal+this.serviceTotal+Math.max(0,sub-this.discount)+this.cart.reduce((v,i)=>v+Math.round((+i.price*+i.quantity)*(sub?Math.max(0,sub-this.discount)/sub:1)*+i.tax_rate)/100,0);}
  get packagingTotal(){return ['pickup','express'].includes(this.fulfillment)?Math.round(this.cart.reduce((sum,item)=>sum+Number(this.data?.products.find((p:any)=>p.id===item.product_id)?.packaging_fee??item.packaging_fee??0)*Number(item.quantity),0)*100)/100:0;}
  get serviceTotal(){return this.fulfillment==='dine_in'?Math.round(Math.max(0,this.subtotal-this.discount)*Number(this.data?.business?.service_rate||0))/100:0;}
  fulfillmentName(value:string){return ({dine_in:'En el local',pickup:'Para llevar',express:'Express'} as Record<string,string>)[value]||value;}
  sourceName(value:string){return ({pos:'Mostrador / POS',website:'Sitio web',whatsapp:'WhatsApp directo'} as Record<string,string>)[value]||'Mostrador / POS';}
  async refreshFinance(){await this.run(async()=>{await this.refresh();});}
  async importedOrder(order:any){const keepCart=!!this.cart.length;const linkedSale=this.simpleSale&&this.linkedCatalog&&!!order.external_id;if(keepCart||linkedSale)this.tab='orders';else this.edit(order);await this.refreshFinance();this.notice='Pedido del sitio importado #'+order.id+(keepCart?'. Tu carrito anterior se conserva en Nueva venta.':linkedSale?'. Podés cobrarlo desde Ventas y pendientes.':'. Revisá sus datos antes de cobrar o enviarlo a cocina.');this.cd.detectChanges();}
  get totalLabel(){return this.mode==='taller'?'Orden de trabajo':this.mode==='salon'?'Servicio / venta':'Pedido';}
  money(v:any){return new Intl.NumberFormat('es-CR',{style:'currency',currency:'CRC'}).format(Number(v||0));}
  date(v:string){return v?posDate(v).toLocaleString('es-CR',{timeZone:'America/Costa_Rica'}):'—';}
  status(v:string){return ({open:'Abierto',queued:'En cola',preparing:'En preparación',ready:'Listo',paid:'Pagado',cancelled:'Cancelado',refunded:'Devuelto',split:'Separada en cuentas',served:'Entregado',pending:'Pendiente',confirmed:'Confirmada',completed:'Completada'} as any)[v]||v;}
  paymentName(v:string){return ({credit:'A crédito',cash:'Efectivo',card:'Tarjeta',sinpe:'SINPE',transfer:'Transferencia'} as any)[v]||v;}
  businessSettings={name:'',mode:'restaurante',tables:0};
  editBusinessSettings(){const b=this.data?.business;if(b)this.businessSettings={name:b.name,mode:b.mode,tables:b.tables};}
  async saveBusinessSettings(){await this.run(async()=>{const b=await this.request(this.path('/settings'),'PUT',this.businessSettings);if(this.mode!==b.mode){this.mode=b.mode;this.resetProduct();}this.businesses=this.businesses.map(x=>x.id===b.id?{...x,...b}:x);await this.refresh();this.notice='Negocio configurado. Ya podés operar tu POS.';});}
  async enter(b:any){await this.run(async()=>{this.mode=b.mode;this.bid=b.id;this.tab='dashboard';this.resetProduct();this.resetCart();this.report=null;this.team=null;this.openedDays={};await this.refresh();if(this.rights.role==='kitchen')this.tab='kitchen';this.editBusinessSettings();});}
  async refresh(){if(!this.bid)return;const bid=this.bid;const data=await this.request('/business/'+bid+'/state');if(bid!==this.bid)return;this.data=data;this.orderDays=groupOrderDays(data.orders);this.kitchenDays=groupOrderDays(data.orders,true);this.dashboardRevision=JSON.stringify([data.orders.map((o:any)=>[o.id,o.revision]),data.movements.filter((m:any)=>m.kind!=='stock').map((m:any)=>m.id),data.finance_revision||'']);if(!this.visibleTabs.some(t=>t[0]===this.tab))this.tab='dashboard';this.cd.detectChanges();}
  path(p:string){return '/business/'+this.bid+p;}
  async mutate(p:string,body:any,method='POST'){const r=await this.request(this.path(p),method,body);if(this.data?.connect?.provider==='zenit'&&this.rights.manage)await this.request(this.path('/connect/zenit/sync'),'POST',{}).catch(()=>{});await this.refresh();return r;}
  async navigate(tab:string){if(!this.visibleTabs.some(t=>t[0]===tab))return;this.tab=tab;this.menuOpen=false;if(tab==='credit')this.creditOrderId=0;if(tab==='team')await this.loadTeam();if(tab==='audit')await this.loadAudit();if(tab==='reports')await this.loadReport();if(tab==='appointments')await this.run(async()=>{await this.refresh();});}
  dayOpen(section:string,day:string){return this.openedDays[section+':'+day]??day===this.today();}
  toggleDay(section:string,day:string,event:Event){this.openedDays[section+':'+day]=(event.target as HTMLDetailsElement).open;}
  trackDay(_index:number,day:OrderDay){return day.day;}
  trackId(_index:number,item:any){return item.id;}
  trackLane(_index:number,lane:any){return lane.status;}
  changeQuantity(item:any,direction:-1|1,event?:Event){event?.preventDefault();item.quantity=stepQuantity(item.quantity,direction);}
  scrollKitchen(track:HTMLElement,direction:-1|1){const card=track.querySelector<HTMLElement>('.kitchen-card');track.scrollBy({left:direction*((card?.offsetWidth||track.clientWidth)+16),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
  kitchenKey(event:KeyboardEvent,track:HTMLElement){if(event.target!==event.currentTarget)return;if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();this.scrollKitchen(track,event.key==='ArrowLeft'?-1:1);}}
  add(p:any){if(this.simpleSale&&!this.canDirectAdd(p)){this.error='No hay más existencias disponibles de '+p.name+'.';return;}this.onScroll();const existing=this.cart.find(i=>i.product_id===p.id);if(existing)existing.quantity=+existing.quantity+1;else this.cart.push({product_id:p.id,name:p.name,price:p.price,tax_rate:p.tax_rate,quantity:1});}
  scan(){const p=this.products.find((p:any)=>p.sku===this.search);if(p){this.add(p);this.search='';}}
  resetCart(){this.resetDirectSale();this.cartKey=crypto.randomUUID();this.cart=[];this.label='Mostrador';this.tableNumber=null;this.tableSession=null;this.customerId=null;this.cartCustomer={customer_id:null,loyalty_code:null};this.notes='';this.discount=0;this.sourceChannel='pos';this.fulfillment='dine_in';this.externalOrderId='';this.editingOrder=0;this.approvalEmail='';this.approvalPin='';this.adjustmentReason='';}
  tablePending(n:number){return this.pending.filter((o:any)=>o.table_number===n);}
  tableBalance(n:number){return this.tablePending(n).reduce((sum:number,o:any)=>sum+(+o.total||0),0);}
  get tableBills(){return (this.data?.orders||[]).filter((o:any)=>o.table_number===this.tablePanel&&o.status!=='split'&&(this.tablePanelSession?o.table_session===this.tablePanelSession:['open','queued','preparing','ready'].includes(o.status))).sort((a:any,b:any)=>a.id-b.id);}
  useTable(n:number){const orders=this.tablePending(n);if(!orders.length){this.startTableAccount(n);return;}this.tablePanel=n;this.tablePanelSession=orders[0].table_session||null;}
  startTableAccount(n:number){if(this.cart.length&&!confirm('¿Descartar el pedido sin guardar y abrir otra cuenta?'))return;const pending=this.tablePending(n);const session=pending[0]?.table_session||null;const count=session?(this.data?.orders||[]).filter((o:any)=>o.table_number===n&&o.table_session===session&&o.status!=='split').length:pending.length;this.resetCart();this.tableNumber=n;this.tableSession=session;this.label=`Mesa ${n} · Cuenta ${count+1}`;this.tablePanel=0;this.tab='sale';}
  setCartCustomer(customer:BillCustomer){this.cartCustomer=customer;this.customerId=customer.customer_id;if(customer.customer_id){this.saleQuickName='';this.saleQuickPhone='';this.quickCustomerAttempt=null;}}
  canSplit(o:any){return this.rights.sell&&o.table_number&&!o.external_id&&['open','queued','preparing','ready'].includes(o.status);}
  openSplit(o:any){this.tablePanel=0;this.paymentOrder=null;this.splitOrder=o;}
  async splitCompleted(result:any){const source=this.splitOrder;this.splitOrder=null;await this.run(async()=>{await this.refresh();this.tablePanel=source.table_number;this.tablePanelSession=this.tablePending(source.table_number)[0]?.table_session||source.table_session;this.notice=`Cuenta separada en ${result.accounts.length} cuentas. Ya podés cobrar cada una.`;});}
  loyaltyMessage(o:any){const name=o.loyalty_name||'el cliente';return o.loyalty_status==='credited'?`${o.loyalty_points||0} puntos acreditados a ${name}`:o.loyalty_status==='pending'?`Puntos de ${name} pendientes de sincronizar`:o.loyalty_status==='void_pending'?'Reversión de puntos pendiente':o.loyalty_status==='reversed'?`${o.loyalty_points||0} puntos revertidos`:'';}
  async retryLoyalty(o:any){await this.run(async()=>{const updated=await this.mutate('/loyalty/retry',{order_id:o.id});if(this.receipt?.id===o.id)this.receipt=updated;this.notice=this.loyaltyMessage(updated);});}
  occupied(n:number){return this.pending.some((o:any)=>o.table_number===n);}
  edit(o:any){if(!['open','queued'].includes(o.status)||o.split_parent_id){this.tab='orders';return;}this.resetDirectSale();this.tablePanel=0;this.editingOrder=o.id;this.editingRevision=o.revision;this.sourceChannel=o.source_channel||'pos';this.fulfillment=o.fulfillment||'dine_in';this.externalOrderId=o.external_id||'';this.cart=o.items.map((i:any)=>({...i,quantity:+i.quantity}));this.label=o.label;this.tableNumber=o.table_number;this.tableSession=o.table_session||null;this.customerId=o.customer_id;this.cartCustomer={customer_id:o.customer_id||null,loyalty_code:o.loyalty_code||null,loyalty_name:o.loyalty_name};this.notes=o.notes;this.discount=+o.discount;this.tab='sale';}

  async saveOrder(checkout=false,sendKitchen=false){
    await this.run(async()=>{
      if(!this.cart.length)throw Error('Agregá al menos un producto.');
      if(this.cart.some(i=>!Number.isFinite(+i.quantity)||+i.quantity<=0||+i.quantity>999999))throw Error('Indicá una cantidad válida mayor que cero.');
      const body={
        expected_revision:this.editingOrder?this.editingRevision:null,
        request_key:this.cartKey,
        source_channel:this.sourceChannel,
        fulfillment:this.fulfillment,
        label:this.label,
        table_number:this.tableNumber?+this.tableNumber:null,
        table_session:this.tableNumber?this.tableSession:null,
        customer_id:this.customerId?+this.customerId:null,
        loyalty_code:this.cartCustomer.loyalty_code,
        notes:this.notes,
        discount:+this.discount,
        send_to_kitchen:sendKitchen,
        adjustment_reason:this.adjustmentReason,
        approval:this.needsApproval&&!this.rights.manage?{email:this.approvalEmail,pin:this.approvalPin}:null,
        items:this.cart.map(i=>({product_id:i.product_id,quantity:+i.quantity,unit_price:+i.price}))
      };
      const o=await this.mutate('/orders'+(this.editingOrder?'/'+this.editingOrder:''),body,this.editingOrder?'PUT':'POST');
      this.resetCart();
      this.tab='orders';
      this.notice=(sendKitchen?'Comanda enviada a cocina #':this.simpleSale?'Venta pendiente #':'Pedido guardado #')+o.id;
      if(sendKitchen)this.queueComandaPrint(o);
      if(checkout)this.openPayment(o);
    });
    this.approvalPin='';
  }

  async transition(o:any,status:string){
    if(status==='cancelled'&&!confirm('¿Cancelar este pedido?'))return;
    await this.run(async()=>{
      const updated=await this.mutate('/orders/'+o.id+'/status',{status});
      if(status==='queued')this.queueComandaPrint(updated);
    });
  }

  private async queueComandaPrint(o:any){
    this.receipt=null;
    try{
      const result=await this.printAgent.printPreparation(o,this.data?.business);
      this.comanda=null;
      this.notice=result.duplicate
        ? `Las comandas #${o.id} ya estaban impresas; se evitó el duplicado.`
        : `Pedido #${o.id} distribuido automáticamente a sus estaciones de preparación.`;
    }catch(e:any){
      // El pedido ya está guardado y en cocina. Se abre la vista como respaldo,
      // pero nunca se dispara el diálogo del navegador sin autorización.
      this.comanda=o;
      this.notice=`Pedido #${o.id} enviado a preparación. Una ruta no se imprimió automáticamente: ${e.message}`;
    }
    this.cd.detectChanges();
  }

  openPayment(o:any){this.paymentQuickName='';this.paymentQuickPhone='';this.paymentReviewNotice='';this.error='';this.tablePanel=0;this.paymentCustomer={customer_id:o.customer_id||null,loyalty_code:o.loyalty_code||null,loyalty_name:o.loyalty_name};this.invoiceNumber=o.invoice_number||'';this.paymentOrder=o;this.method='cash';this.received=+o.total;this.creditKey=crypto.randomUUID();this.creditChoice='full';this.creditInitial=0;this.creditMethod='cash';this.creditReference='';this.creditDue='';}
  get creditBalance(){return Math.round((+(this.paymentOrder?.total||0)-(+this.creditInitial||0))*100)/100;}
  get validCredit(){const value=+this.creditInitial;return this.rights.manage&&(!!this.paymentCustomer.customer_id||(!this.paymentOrder?.external_id&&this.validQuickIdentity(this.paymentQuickName,this.paymentQuickPhone)))&&!!this.data?.register&&Number.isFinite(value)&&value>=0&&this.creditInitial!==null&&Math.abs(value*100-Math.round(value*100))<.000001&&this.creditBalance>0&&(this.creditChoice==='full'||value>0)&&(!this.creditDue||this.creditDue>=this.today());}
  viewCredit(o:any){this.receipt=null;this.creditOrderId=o.id;this.tab='credit';this.menuOpen=false;}
  async pay(){await this.run(async()=>{
    if(this.method==='credit'){
      if(!this.validCredit)throw Error('Elegí un cliente o escribí su nombre, abrí la caja y revisá el abono inicial y la fecha de pago.');
      const sale=this.paymentOrder;
      if(!this.paymentCustomer.customer_id){
        this.setPaymentCustomer(await this.createQuickCreditCustomer(this.paymentQuickName,this.paymentQuickPhone));
        if(this.paymentOrder?.id!==sale.id||!this.validCredit)throw Error('Revisá la cuenta antes de confirmar el crédito.');
      }
      const credit=await this.mutate('/orders/'+sale.id+'/credit',{request_key:this.creditKey,expected_revision:sale.revision||null,customer_id:this.paymentCustomer.customer_id,invoice_number:this.invoiceNumber,due_date:this.creditDue||null,initial_payment:{amount:+this.creditInitial,method:this.creditMethod,reference:this.creditReference}});
      this.paymentOrder=null;
      this.receipt={...sale,status:'paid',payment_method:'credit',customer_id:this.paymentCustomer.customer_id,paid_at:credit.created_at||sale.paid_at,...this.data.orders.find((o:any)=>o.id===sale.id),credit};
      this.notice=`Venta #${sale.id} a crédito. Abonado ${this.money(credit.paid)}. Saldo pendiente ${this.money(credit.balance)}. Los próximos pagos se registran en Cuentas por cobrar.`;
      return;
    }
    const o=await this.mutate('/orders/'+this.paymentOrder.id+'/pay',{method:this.method,received:+this.received,invoice_number:this.invoiceNumber,expected_revision:this.paymentOrder.revision||null,customer_id:this.paymentCustomer.customer_id,loyalty_code:this.paymentCustomer.loyalty_code});
    this.paymentOrder=null;this.receipt=o;
    try{
      const result=await this.printAgent.printReceipt(o,this.data?.business,this.customerName(o.customer_id));
      this.notice=result.duplicate
        ? `Venta #${o.id} registrada. El comprobante ya estaba impreso.`
        : `Venta #${o.id} registrada y comprobante impreso para el cliente.`;
    }catch(e:any){
      this.notice=`Venta #${o.id} registrada. No se imprimió el comprobante automáticamente: ${e.message}`;
    }
    if(this.loyaltyMessage(o))this.notice+=' '+this.loyaltyMessage(o)+'.';
  });}
  async refund(o:any){const reason=prompt('Motivo de devolución total (reintegra todas las existencias):');if(!reason)return;await this.run(async()=>{await this.mutate('/orders/'+o.id+'/refund',{reason});this.notice='Devolución registrada. Realizá el reintegro al cliente por '+this.paymentName(o.payment_method)+'.';});}
  print(){window.print();}
  async reprintComanda(){
    if(!this.comanda)return;
    const order=this.comanda;
    try{
      // Una reimpresión explícita usa una clave nueva; el control de duplicados
      // permanece activo únicamente para los envíos automáticos accidentales.
      await this.printAgent.printPreparation({...order,revision:`${order.revision||0}-reprint-${Date.now()}`},this.data?.business);
      this.comanda=null;
      this.notice=`Comandas #${order.id} reimpresas en sus estaciones.`;
    }catch(e:any){
      this.notice=`No se pudo reimprimir con el agente: ${e.message}`;
    }
    this.cd.detectChanges();
  }
  async reprintReceipt(){
    if(!this.receipt)return;
    if(this.receipt.payment_method==='credit'){this.print();return;}
    const order=this.receipt;
    try{
      await this.printAgent.printReceipt({...order,revision:`${order.revision||0}-reprint-${Date.now()}`},this.data?.business,this.customerName(order.customer_id));
      this.notice=`Comprobante #${order.id} reimpreso para el cliente.`;
    }catch(e:any){
      this.notice=`No se pudo reimprimir el comprobante con el agente: ${e.message}`;
    }
    this.cd.detectChanges();
  }
  async refreshPrintAgent(){
    this.printAgentChecking=true;
    await this.printAgent.check();
    this.printAgentChecking=false;
    this.cd.detectChanges();
  }
  async savePrintAgent(){
    this.printAgent.save(this.printAgentUrl,this.printAgentKey);
    this.printAgentUrl=this.printAgent.url;
    this.printAgentKey=this.printAgent.apiKey;
    await this.refreshPrintAgent();
    this.notice=this.printAgent.state==='online'
      ? `Estación vinculada: ${this.printAgent.printerLabel}.`
      : this.printAgent.state==='unconfigured'
        ? 'El agente respondió, pero falta elegir la impresora o copiar la clave correcta.'
        : this.printAgent.lastError;
  }
  printAgentStateLabel(){return ({checking:'Comprobando…',online:'Conectada',offline:'Desconectada',unconfigured:'Pendiente de configurar'} as Record<string,string>)[this.printAgent.state]||this.printAgent.state;}
  showComanda(o:any){const source=o.preparation_order_id?this.data?.orders.find((p:any)=>p.id===o.preparation_order_id):o;if(!source){this.notice='La comanda original #'+o.preparation_order_id+' se conserva en el historial de preparación.';return;}this.receipt=null;this.comanda=source;}
  editProduct(p:any){this.productId=p.id;this.product={...this.blankProduct()};for(const k of Object.keys(this.product))if(p[k]!==undefined&&p[k]!==null)this.product[k]=p[k];this.tab='products';}
  async saveProduct(){await this.run(async()=>{
    if(this.linkedCatalog&&!this.productId)throw Error('Creá el artículo desde el catálogo de Zénit.');
    if(this.autoProductCode&&!String(this.product.sku||'').trim())this.product.sku=(this.serviceItem?'SER-':'PRO-')+crypto.randomUUID();
    const saved={...this.product};
    if(!this.preparationCatalog){saved.print_station='none';saved.packaging_fee=0;}
    if(this.serviceCatalog&&!saved.track_stock){
      const existing=this.data?.products?.find((p:any)=>p.id===this.productId);
      if(!this.linkedCatalog&&existing?.track_stock&&Number(existing.stock)>0)throw Error('Este producto aún tiene existencias. Ajustá el inventario a cero antes de convertirlo en servicio.');
      saved.minimum=0;
    }
    if(this.linkedCatalog){
      const linked=this.data.products.find((p:any)=>p.id===this.productId);
      if(!linked)throw Error('No se encontró el artículo vinculado. Actualizá el catálogo.');
      saved.sku=linked.sku;saved.track_stock=linked.track_stock;
    }
    const label=this.itemLabel;
    await this.mutate('/products'+(this.productId?'/'+this.productId:''),saved,this.productId?'PUT':'POST');
    this.resetProduct();
    this.notice=(label==='servicio'?'Servicio':'Producto')+' guardado.'+(saved.track_stock?' Podés cargar sus existencias en Inventario.':'');
  });}
  async saveStock(){await this.run(async()=>{const {product_id,...p}=this.stockForm;if(!this.stockProducts.some((item:any)=>item.id===product_id))throw Error('Seleccioná un producto con control de existencias.');await this.mutate('/products/'+product_id+'/stock',p);this.stockForm={request_key:crypto.randomUUID(),product_id:0,kind:'entry',quantity:0,reason:''};this.notice='Inventario actualizado.';});}
  editCustomer(c:any){this.customerEdit=c.id;this.customer={name:c.name,phone:c.phone,email:c.email};}
  async saveCustomer(){await this.run(async()=>{await this.mutate('/customers'+(this.customerEdit?'/'+this.customerEdit:''),this.customer,this.customerEdit?'PUT':'POST');this.customerEdit=0;this.customer={name:'',phone:'',email:''};this.notice='Cliente guardado.';});}
  async cashAction(close=false){if(close&&!confirm('¿Cerrar la caja con el efectivo contado indicado?'))return;await this.run(async()=>{const r=await this.mutate('/register/'+(close?'close':'open'),{amount:+this.cashAmount});this.cashAmount=0;this.notice=close?'Caja cerrada. Diferencia: '+this.money(r.difference):'Caja abierta.';});}
  async saveCash(){await this.run(async()=>{await this.mutate('/cash',this.cashForm);this.cashForm={kind:'expense',amount:0,reason:''};this.notice='Movimiento registrado.';});}
  async loadReport(){await this.run(async()=>{this.report=await this.request(this.path('/reports')+'?start='+this.start+'&end='+this.end);});}
  exportCSV(){if(!this.report)return;const rows=[['Venta','Fecha','Método','Subtotal','Descuento','Impuesto','Total'],...this.report.orders.map((o:any)=>[o.id,this.date(o.paid_at),this.paymentName(o.payment_method),o.subtotal,o.discount,o.tax,o.total])];const csv='\ufeff'+rows.map(r=>r.map((v:any)=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');const u=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='ventas-'+this.start+'.csv';a.click();URL.revokeObjectURL(u);}
  async saveAppointment(){await this.run(async()=>{await this.mutate('/appointments'+(this.appointmentId?'/'+this.appointmentId:''),{...this.appointment,customer_id:+this.appointment.customer_id,at:new Date(this.appointment.at).toISOString()},this.appointmentId?'PUT':'POST');this.appointmentId=0;this.appointment={customer_id:0,title:'',at:'',status:'pending',notes:''};this.notice=this.tableReservations?'Reservación guardada.':'Cita guardada.';});}
  editAppointment(p:any){this.appointmentId=p.id;const d=new Date(p.at);this.appointment={customer_id:p.customer_id,title:p.title,at:new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16),status:p.status,notes:p.notes};const form=document.getElementById('pos-appointment-form');form?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});form?.querySelector<HTMLInputElement>('input[name="at"]')?.focus({preventScroll:true});}
  async changePassword(){await this.run(async()=>{const r=await this.request('/auth/password','POST',{current:this.currentPassword,password:this.nextPassword});this.token=r.token;sessionStorage.setItem('systemlab-pos-token',this.token);this.currentPassword='';this.nextPassword='';this.notice='Contraseña actualizada. Las sesiones anteriores quedaron cerradas.';});}
  async loadTeam(){await this.run(async()=>{this.team=await this.request(this.path('/team'));});}
  async saveStaff(){await this.run(async()=>{if(this.staff.password.trim().length<8)throw Error('La contraseña debe tener al menos 8 caracteres.');await this.request(this.path('/team'),'POST',this.staff);this.staff={name:'',email:'',password:'',role:'waiter',can_pay:true};this.team=await this.request(this.path('/team'));this.notice='Empleado creado con acceso a este local.';});}
  editStaff(u:any){this.staffEdit={...u};this.staffPassword='';}
  async saveStaffAccess(){await this.run(async()=>{await this.request(this.path('/team/'+this.staffEdit.id),'PUT',{role:this.staffEdit.role,can_pay:this.staffEdit.can_pay});this.staffEdit=null;this.team=await this.request(this.path('/team'));this.notice='Permisos actualizados para este local.';});}
  async connectStaff(){await this.run(async()=>{await this.request(this.path('/team/'+this.linkStaff),'PUT',{role:this.linkRole,can_pay:this.linkPay});this.linkStaff=0;this.team=await this.request(this.path('/team'));this.notice='Empleado vinculado a este local.';});}
  async removeStaff(u:any){if(!confirm('¿Retirar el acceso de '+u.name+' a este local? Sus ventas se conservan.'))return;await this.run(async()=>{await this.request(this.path('/team/'+u.id),'DELETE');this.staffEdit=null;this.team=await this.request(this.path('/team'));this.notice='Acceso retirado.';});}
  async resetStaffPassword(){await this.run(async()=>{await this.request(this.path('/team/'+this.staffEdit.id+'/password'),'POST',{password:this.staffPassword});this.staffPassword='';this.notice='Contraseña restablecida. Se cerraron sus sesiones y se desactivó su código de autorización.';});}
  async savePin(){await this.run(async()=>{await this.request(this.path('/pin'),'POST',{current_password:this.pinPassword,pin:this.pinCode});await this.refresh();this.notice='Código de autorización guardado para este local.';});this.pinPassword='';this.pinCode='';}
  async loadAudit(){await this.run(async()=>{this.auditRows=await this.request(this.path('/audit'));});}
  customerName(id:number){return this.data?.customers.find((c:any)=>c.id===id)?.name||'Consumidor final';}
  productName(id:number){return this.data?.products.find((p:any)=>p.id===id)?.name||'—';}
}
