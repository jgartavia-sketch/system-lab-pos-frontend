import { TestBed, ComponentFixture } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { PosHub } from './pos-hub';
import { groupOrderDays } from './pos-order-groups';

describe('Interacciones del POS', () => {
  let fixture: ComponentFixture<PosHub>;
  let component: PosHub;
  function render() { fixture.changeDetectorRef.markForCheck(); fixture.detectChanges(); }
  const product = {id:1,name:'Refresco',price:1500,tax_rate:13,stock:20,minimum:0,active:true,track_stock:true,category:'Bebidas',sku:'REF'};
  beforeEach(async () => {
    sessionStorage.clear();
    await TestBed.configureTestingModule({imports:[PosHub],providers:[provideRouter([]),{provide:ActivatedRoute,useValue:{paramMap:of(convertToParamMap({mode:'restaurante'}))}}]}).compileComponents();
    fixture = TestBed.createComponent(PosHub); component = fixture.componentInstance;
    render(); await fixture.whenStable();
    component.account = {id:2,name:'Dueño',email:'owner@example.com',ceo:false}; component.bid=1;
    component.data = {business:{id:1,name:'Restaurante',tables:0},permissions:{role:'owner',sell:true,pay:true,cash:true,team:true,manage:false},products:[product],customers:[],orders:[],register:{id:1},movements:[],appointments:[],registers:[]};
  });
  afterEach(() => { fixture.destroy(); vi.restoreAllMocks(); });
  it('los botones visibles de cantidad suman y restan una unidad', async () => {
    component.tab='sale'; component.add(product); render(); await fixture.whenStable();
    const plus = fixture.nativeElement.querySelector('button[aria-label="Sumar una unidad de Refresco"]') as HTMLButtonElement;
    plus.click(); render(); await fixture.whenStable();
    plus.click(); render(); await fixture.whenStable();
    expect(component.cart[0].quantity).toBe(3);
    expect((fixture.nativeElement.querySelector('#quantity-1') as HTMLInputElement).value).toBe('3');
    const minus = fixture.nativeElement.querySelector('button[aria-label="Restar una unidad de Refresco"]') as HTMLButtonElement;
    minus.click(); render(); await fixture.whenStable();
    expect(component.cart[0].quantity).toBe(2);
    expect(fixture.nativeElement.querySelector('.quantity-field label').textContent).toContain('Cantidad');
  });
  it('abre hoy, mantiene días separados y conserva la elección al actualizar pedidos', async () => {
    vi.spyOn(component,'today').mockReturnValue('2026-09-09');
    const orders=[{id:1,created_at:'2026-09-08T15:00:00Z',status:'paid',items:[],total:100},{id:2,created_at:'2026-09-09T15:00:00Z',status:'open',items:[],total:200}];
    component.tab='orders';component.data.orders=orders;component.orderDays=groupOrderDays(orders);render();await fixture.whenStable();
    const groups=fixture.nativeElement.querySelectorAll('.day-accordion') as NodeListOf<HTMLDetailsElement>;
    expect(groups[0].open).toBe(true);expect(groups[1].open).toBe(false);
    expect(groups[0].textContent).toContain('#2');expect(groups[0].textContent).not.toContain('#1');
    groups[1].open=true;groups[1].dispatchEvent(new Event('toggle'));render();
    vi.spyOn(component,'request').mockResolvedValue({...component.data,orders:orders.map(o=>({...o,revision:2}))});
    await component.refresh();render();await fixture.whenStable();
    expect((fixture.nativeElement.querySelectorAll('.day-accordion')[1] as HTMLDetailsElement).open).toBe(true);
    expect(fixture.nativeElement.querySelectorAll('.day-accordion')[1].textContent).toContain('#1');
  });
  it('Mi cuenta del dueño no ofrece crear cuentas ni agregar locales', async () => {
    component.tab='account';render();await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('solicitá la autorización de System Lab');
    expect(fixture.nativeElement.querySelector('a.central-panel-link')).toBeNull();
    expect(fixture.nativeElement.querySelector('[name="businessName"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[name="ownerEmail"]')).toBeNull();
  });
  it('estima empaque para llevar y servicio en el local sin duplicarlos', () => {
    component.data.business.service_rate=10;
    component.data.products=[{...product,tax_rate:0,packaging_fee:400}];
    component.add(component.data.products[0]);component.add(component.data.products[0]);
    component.fulfillment='pickup';expect(component.packagingTotal).toBe(800);expect(component.serviceTotal).toBe(0);expect(component.estimatedTotal).toBe(3800);
    component.fulfillment='dine_in';expect(component.packagingTotal).toBe(0);expect(component.serviceTotal).toBe(300);expect(component.estimatedTotal).toBe(3300);
    component.resetCart();expect(component.sourceChannel).toBe('pos');expect(component.externalOrderId).toBe('');
  });
  it('muestra varias cuentas en una mesa y conserva la ocupación al pagar una',async()=>{
    component.data.business.tables=3;component.tab='dashboard';
    component.data.orders=[{id:10,label:'Ana',table_number:2,table_session:'visit-1',status:'open',items:[],total:6000},{id:11,label:'Luis',table_number:2,table_session:'visit-1',status:'open',items:[],total:11000}];
    component.useTable(2);render();await fixture.whenStable();
    expect(fixture.nativeElement.querySelectorAll('.table-bill').length).toBe(2);expect(component.tableBalance(2)).toBe(17000);
    component.data.orders[0].status='paid';expect(component.occupied(2)).toBe(true);expect(component.tableBalance(2)).toBe(11000);
    component.startTableAccount(2);expect(component.label).toBe('Mesa 2 · Cuenta 3');expect(component.tableSession).toBe('visit-1');
    component.data.orders[1].status='paid';expect(component.occupied(2)).toBe(false);
    component.useTable(2);expect(component.tableNumber).toBe(2);expect(component.tableSession).toBeNull();expect(component.editingOrder).toBe(0);
  });
  it('cobra el id de la cuenta seleccionada con su cliente y su revisión',async()=>{
    const bill={id:11,label:'Luis',revision:4,customer_id:null,table_number:2,status:'ready',total:11000,items:[]};
    const mutate=vi.spyOn(component,'mutate').mockResolvedValue({...bill,status:'paid',customer_id:8,loyalty_name:'Luis',loyalty_status:'credited',loyalty_points:7});
    vi.spyOn(component.printAgent,'printReceipt').mockResolvedValue({duplicate:false});
    component.openPayment(bill);component.method='sinpe';component.paymentCustomer={customer_id:null,loyalty_code:'A02',loyalty_name:'Luis'};
    await component.pay();
    expect(mutate).toHaveBeenCalledWith('/orders/11/pay',{method:'sinpe',received:11000,invoice_number:'',expected_revision:4,customer_id:null,loyalty_code:'A02'});
    expect(component.notice).toContain('7 puntos acreditados a Luis');expect(component.receipt.id).toBe(11);
  });
  it('las cuentas derivadas consultan la comanda original y no duplican cocina',()=>{
    const original={id:10,status:'split',kitchen_status:'preparing',items:[{name:'Pizza',quantity:1}]};
    const child={id:11,status:'open',preparation_order_id:10,split_parent_id:10,kitchen_status:null,items:[{name:'Pizza',quantity:.5}]};
    component.data.orders=[original,child];expect(component.kitchenOrders).toHaveLength(1);
    component.showComanda(child);expect(component.comanda).toBe(original);
    component.edit(child);expect(component.editingOrder).toBe(0);expect(component.tab).toBe('orders');
  });
  it('ofrece Crédito al cobrar y envía el cliente y abono inicial en una sola operación',async()=>{
    component.mode='salon';component.tab='orders';component.data.permissions.manage=true;
    component.data.customers=[{id:8,name:'Ana'}];
    const sale={id:35,label:'Servicio',revision:2,customer_id:null,status:'open',total:3000,items:[]};
    component.openPayment(sale);render();await fixture.whenStable();
    const method=fixture.nativeElement.querySelector('select[name="method"]') as HTMLSelectElement;
    expect(Array.from(method.options).some(o=>o.value==='credit'&&o.textContent==='Crédito')).toBe(true);
    component.method='credit';render();await fixture.whenStable();
    expect(component.validCredit).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Abono inicial');
    component.paymentCustomer={customer_id:8,loyalty_code:null};component.creditInitial=1000;component.creditMethod='sinpe';
    expect(component.creditBalance).toBe(2000);expect(component.validCredit).toBe(true);
    const credit={id:7,order_id:35,paid:1000,balance:2000,status:'partial'};
    const mutate=vi.spyOn(component,'mutate').mockResolvedValue(credit);
    const printer=vi.spyOn(component.printAgent,'printReceipt');
    await component.pay();
    expect(mutate).toHaveBeenCalledWith('/orders/35/credit',{request_key:component.creditKey,expected_revision:2,customer_id:8,invoice_number:'',due_date:null,initial_payment:{amount:1000,method:'sinpe',reference:''}});
    expect(component.receipt.credit.balance).toBe(2000);expect(component.paymentOrder).toBeNull();expect(printer).not.toHaveBeenCalled();
    expect(component.notice).toContain('Saldo pendiente');
  });
  it('permite crédito total y conserva la clave de cobro si se pierde la respuesta',async()=>{
    component.mode='salon';component.data.permissions.manage=true;
    component.openPayment({id:35,revision:1,customer_id:8,total:3000});component.method='credit';
    expect(component.creditInitial).toBe(0);expect(component.creditBalance).toBe(3000);expect(component.validCredit).toBe(true);
    const key=component.creditKey;
    const mutate=vi.spyOn(component,'mutate').mockRejectedValueOnce(Error('Respuesta perdida')).mockResolvedValueOnce({id:7,paid:0,balance:3000});
    await component.pay();expect(component.paymentOrder.id).toBe(35);expect(component.creditKey).toBe(key);
    await component.pay();expect(mutate.mock.calls[0][1]).toEqual(mutate.mock.calls[1][1]);
  });
  it('rechaza abonos iniciales inválidos y abre el saldo de la venta elegida',()=>{
    component.data.permissions.manage=true;component.openPayment({id:35,customer_id:8,total:3000});
    for(const amount of [-1,3000,3001,.001]){component.creditInitial=amount;expect(component.validCredit).toBe(false);}
    component.creditInitial=1000;component.data.register=null;expect(component.validCredit).toBe(false);
    component.receipt={id:35};component.viewCredit({id:35});expect(component.receipt).toBeNull();expect(component.tab).toBe('credit');expect(component.creditOrderId).toBe(35);
  });
  it('el salón registra servicios sin cocina ni inventario y genera código interno',async()=>{
    component.mode='salon';component.data.permissions.manage=true;component.tab='products';component.resetProduct();
    component.product.name='Corte';component.product.price=5000;
    render();await fixture.whenStable();render();
    expect(component.product.track_stock).toBe(false);
    expect(fixture.nativeElement.querySelector('[name="printStation"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[name="packagingFee"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[name="pm"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[name="productKind"]')).not.toBeNull();
    const mutate=vi.spyOn(component,'mutate').mockResolvedValue({});
    component.product.print_station='kitchen';component.product.packaging_fee=200;component.product.minimum=3;
    await component.saveProduct();
    expect(mutate).toHaveBeenCalledWith('/products',expect.objectContaining({sku:expect.stringMatching(/^SER-/),track_stock:false,minimum:0,packaging_fee:0,print_station:'none'}),'POST');
    expect(component.notice).toBe('Servicio guardado.');
  });
  it('el producto físico del salón activa existencias y aparece en Inventario',async()=>{
    component.mode='salon';component.data.permissions.manage=true;component.tab='products';component.resetProduct();
    render();await fixture.whenStable();
    const selector=fixture.nativeElement.querySelector('select[name="productKind"]') as HTMLSelectElement;
    selector.selectedIndex=1;selector.dispatchEvent(new Event('change'));render();await fixture.whenStable();render();
    expect(component.product.track_stock).toBe(true);
    expect(fixture.nativeElement.querySelector('[name="pm"]')).not.toBeNull();
    component.product.name='Champú';component.product.minimum=2;
    const mutate=vi.spyOn(component,'mutate').mockResolvedValue({});
    await component.saveProduct();
    expect(mutate).toHaveBeenCalledWith('/products',expect.objectContaining({sku:expect.stringMatching(/^PRO-/),track_stock:true,minimum:2,print_station:'none'}),'POST');
    component.data.products=[{...product,id:1,name:'Champú'},{...product,id:2,name:'Corte',track_stock:false}];
    component.tab='inventory';render();await fixture.whenStable();
    const options=Array.from(fixture.nativeElement.querySelectorAll('select[name="sp"] option') as NodeListOf<HTMLOptionElement>);
    expect(options.map(o=>o.textContent)).toContain('Champú · 20');
    expect(options.some(o=>o.textContent?.includes('Corte'))).toBe(false);
  });
  it('restaurante y heladería conservan preparación, empaque y valores predeterminados',async()=>{
    component.data.permissions.manage=true;component.tab='products';
    for(const mode of ['restaurante','heladeria']){
      component.mode=mode;component.resetProduct();render();await fixture.whenStable();
      expect(component.product.print_station).toBe('kitchen');expect(component.product.track_stock).toBe(true);
      expect(fixture.nativeElement.querySelector('[name="printStation"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[name="packagingFee"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[name="productKind"]')).toBeNull();
    }
    component.product.sku='REF';component.product.packaging_fee=150;
    const mutate=vi.spyOn(component,'mutate').mockResolvedValue({});
    await component.saveProduct();
    expect(mutate).toHaveBeenCalledWith('/products',expect.objectContaining({sku:'REF',packaging_fee:150,print_station:'kitchen'}),'POST');
  });
  it('supermercado y taller ocultan preparación y el taller permite servicios',async()=>{
    component.data.permissions.manage=true;component.tab='products';
    for(const mode of ['supermercado','taller']){
      component.mode=mode;component.resetProduct();render();await fixture.whenStable();
      expect(component.product.print_station).toBe('none');
      expect(fixture.nativeElement.querySelector('[name="printStation"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[name="packagingFee"]')).toBeNull();
      expect(component.product.track_stock).toBe(mode==='supermercado');
      expect(!!fixture.nativeElement.querySelector('[name="productKind"]')).toBe(mode==='taller');
    }
  });
  it('respeta el tipo y código de los artículos vinculados a Zénit',async()=>{
    component.mode='salon';component.data.permissions.manage=true;component.data.connect={provider:'zenit'};
    component.data.products=[{...product,sku:'ZENIT-p-1',remote_kind:'product',track_stock:false}];
    component.tab='products';component.resetProduct();render();await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[name="pn"]')).toBeNull();
    component.editProduct(component.data.products[0]);render();await fixture.whenStable();render();
    expect(component.serviceItem).toBe(false);
    expect(fixture.nativeElement.querySelector('[name="productKind"]')).toBeNull();
    expect((fixture.nativeElement.querySelector('[name="ps"]') as HTMLInputElement).readOnly).toBe(true);
    const mutate=vi.spyOn(component,'mutate').mockResolvedValue({});
    await component.saveProduct();
    expect(mutate).toHaveBeenCalledWith('/products/1',expect.objectContaining({sku:'ZENIT-p-1',track_stock:false,print_station:'none'}),'PUT');
  });

  function directDraft(method:string){
    component.mode='salon';component.tab='sale';component.data.permissions.manage=true;
    component.data.products=[{...product,tax_rate:0}];
    component.resetCart();component.add(component.data.products[0]);component.selectSaleMethod(method);
  }
  it('muestra un catálogo directo y formas de pago sin campos operativos de restaurante',async()=>{
    directDraft('sinpe');render();await fixture.whenStable();render();
    const sale=fixture.nativeElement.querySelector('.simple-sale');
    expect(sale).not.toBeNull();expect(sale.querySelector('.category-accordions')).toBeNull();
    expect(sale.textContent).toContain('Total a cobrar');
    expect(sale.textContent).toContain('Registrar venta');
    expect(sale.querySelector('.sale-pay-methods').textContent).toContain('A crédito');
    expect(fixture.nativeElement.querySelector('.sale-layout')).toBeNull();
    component.mode='restaurante';render();await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.simple-sale')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Guardar y enviar a cocina');
  });
  it('registra una venta directa SINPE con el importe confirmado y sin pasos de cocina',async()=>{
    directDraft('sinpe');
    const order={id:90,total:1500,revision:1,items:[],customer_id:null,status:'open'};
    const mutate=vi.spyOn(component,'mutate').mockResolvedValueOnce(order).mockResolvedValueOnce({...order,status:'paid',payment_method:'sinpe'});
    vi.spyOn(component.printAgent,'printReceipt').mockResolvedValue({duplicate:false});
    await component.submitDirectSale();
    expect(mutate.mock.calls[0]).toEqual(['/orders',expect.objectContaining({send_to_kitchen:false,items:[{product_id:1,quantity:1,unit_price:1500}]}),'POST']);
    expect(mutate.mock.calls[1]).toEqual(['/orders/90/pay',expect.objectContaining({method:'sinpe',received:1500,expected_revision:1})]);
    expect(component.paymentOrder).toBeNull();expect(component.receipt.id).toBe(90);expect(component.tab).toBe('sale');
  });
  it('registra crédito total o parcial y exige un cliente y un importe válido antes de guardar',async()=>{
    directDraft('credit');
    const mutate=vi.spyOn(component,'mutate');
    expect(component.directReady).toBe(false);await component.submitDirectSale();expect(mutate).not.toHaveBeenCalled();
    component.setCartCustomer({customer_id:8,loyalty_code:null});
    component.chooseSaleCredit('partial');expect(component.directReady).toBe(false);
    component.saleInitial=1500;expect(component.directReady).toBe(false);
    component.saleInitial=500;component.saleCreditMethod='sinpe';expect(component.directReady).toBe(true);
    const order={id:91,total:1500,revision:1,items:[],customer_id:8,status:'open'};
    mutate.mockResolvedValueOnce(order).mockResolvedValueOnce({id:11,paid:500,balance:1000});
    await component.submitDirectSale();
    expect(mutate.mock.calls[1]).toEqual(['/orders/91/credit',expect.objectContaining({customer_id:8,initial_payment:{amount:500,method:'sinpe',reference:''}})]);
    expect(component.receipt.credit.balance).toBe(1000);
    component.receipt=null;directDraft('credit');component.setCartCustomer({customer_id:8,loyalty_code:null});
    mutate.mockResolvedValueOnce({...order,id:92}).mockResolvedValueOnce({id:12,paid:0,balance:1500});
    await component.submitDirectSale();
    expect(mutate.mock.calls[3]).toEqual(['/orders/92/credit',expect.objectContaining({initial_payment:{amount:0,method:'cash',reference:''}})]);
  });
  it('no cobra si el precio confirmado difiere y permite revisar el mismo pedido',async()=>{
    directDraft('card');
    const mutate=vi.spyOn(component,'mutate').mockResolvedValueOnce({id:93,total:1500.01,revision:1,items:[],status:'open'});
    await component.submitDirectSale();
    expect(mutate).toHaveBeenCalledTimes(1);expect(component.paymentOrder.id).toBe(93);
    expect(component.method).toBe('card');expect(component.paymentReviewNotice).toContain('distinto');
    expect(component.cart).toHaveLength(0);
  });
  it('conserva la venta y clave de crédito si falla la confirmación',async()=>{
    directDraft('credit');component.setCartCustomer({customer_id:8,loyalty_code:null});
    const mutate=vi.spyOn(component,'mutate').mockResolvedValueOnce({id:94,total:1500,revision:1,customer_id:8,items:[],status:'open'}).mockRejectedValueOnce(Error('Respuesta perdida'));
    await component.submitDirectSale();
    expect(component.paymentOrder.id).toBe(94);
    const key=component.creditKey;
    mutate.mockResolvedValueOnce({id:13,paid:0,balance:1500});
    await component.pay();
    expect(mutate.mock.calls[2]).toEqual(['/orders/94/credit',expect.objectContaining({request_key:key})]);
    expect(component.paymentOrder).toBeNull();
  });
  it('impide cobrar sin caja, efectivo insuficiente o stock insuficiente',()=>{
    directDraft('cash');expect(component.directReady).toBe(true);
    component.saleCash=100;expect(component.directReady).toBe(false);
    component.saleCash=null;component.data.register=null;expect(component.directReady).toBe(false);
    component.data.register={id:1};component.data.products[0].stock=0;expect(component.directReady).toBe(false);
    expect(component.directStockIssue).toContain('Existencias insuficientes');
  });

  it('crea una ficha por nombre al confirmar crédito directo sin registro previo',async()=>{
    directDraft('credit');component.saleQuickName='  María   Rodríguez  ';
    expect(component.directReady).toBe(true);
    const request=vi.spyOn(component,'request').mockResolvedValue({id:21,name:'María Rodríguez',phone:'',email:''});
    const order={id:95,total:1500,revision:1,items:[],customer_id:21,status:'open'};
    const mutate=vi.spyOn(component,'mutate').mockResolvedValueOnce(order).mockResolvedValueOnce({id:15,paid:0,balance:1500});
    await component.submitDirectSale();
    expect(request).toHaveBeenCalledWith('/business/1/customers','POST',{name:'María Rodríguez',phone:'',email:''});
    expect(mutate.mock.calls[0][1]).toEqual(expect.objectContaining({customer_id:21}));
    expect(mutate.mock.calls[1]).toEqual(['/orders/95/credit',expect.objectContaining({customer_id:21,initial_payment:{amount:0,method:'cash',reference:''}})]);
    expect(component.receipt.credit.balance).toBe(1500);
  });
  it('crea un cliente rápido desde el cobro de una venta pendiente y conserva el cliente al reintentar',async()=>{
    component.mode='salon';component.data.permissions.manage=true;
    component.openPayment({id:96,total:1500,revision:1,items:[],customer_id:null,status:'open'});
    component.method='credit';component.paymentQuickName='Luis';component.paymentQuickPhone='88888888';
    component.chooseCredit('partial');component.creditInitial=500;component.creditMethod='sinpe';
    expect(component.validCredit).toBe(true);
    const request=vi.spyOn(component,'request').mockResolvedValue({id:22,name:'Luis',phone:'88888888'});
    const mutate=vi.spyOn(component,'mutate').mockRejectedValueOnce(Error('Respuesta perdida')).mockResolvedValueOnce({id:16,paid:500,balance:1000});
    await component.pay();
    const key=component.creditKey;
    expect(component.paymentCustomer.customer_id).toBe(22);expect(component.paymentOrder.id).toBe(96);
    await component.pay();
    expect(request).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[1]).toEqual(['/orders/96/credit',expect.objectContaining({customer_id:22,request_key:key,initial_payment:{amount:500,method:'sinpe',reference:''}})]);
  });
  it('no duplica una ficha si aparece después de una respuesta incierta al crearla',async()=>{
    directDraft('credit');component.saleQuickName='Sandra';
    const request=vi.spyOn(component,'request').mockRejectedValueOnce(Error('Timeout'));
    const existing={id:23,name:'Sandra',phone:'',email:''};
    vi.spyOn(component,'refresh').mockImplementation(async()=>{component.data.customers=[existing];});
    const mutate=vi.spyOn(component,'mutate');
    await component.submitDirectSale();
    expect(mutate).not.toHaveBeenCalled();expect(component.quickMatches('sandra')).toEqual([existing]);
    await component.submitDirectSale();
    expect(request).toHaveBeenCalledTimes(1);expect(mutate).not.toHaveBeenCalled();
    component.selectQuickExisting(existing,'sale');
    mutate.mockResolvedValueOnce({id:97,total:1500,revision:1,items:[],customer_id:23}).mockResolvedValueOnce({id:17,paid:0,balance:1500});
    await component.submitDirectSale();
    expect(request).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[1][1]).toEqual(expect.objectContaining({customer_id:23}));
  });
  it('exige un nombre no vacío e impide sustituir el cliente de un pedido web',()=>{
    directDraft('credit');component.saleQuickName='   ';expect(component.directReady).toBe(false);
    component.openPayment({id:98,total:1500,revision:1,external_id:'WEB-1',customer_id:null});
    component.method='credit';component.paymentQuickName='Cliente nuevo';expect(component.validCredit).toBe(false);
  });

});
