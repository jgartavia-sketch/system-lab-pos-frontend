import '@angular/compiler';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {PosPayables} from './pos-payables';

const account=(balance=1000,paid=0)=>({id:1,creditor_name:'Proveedor ABC',original:1000,paid,balance,reference:'',due_date:null,created_at:'2026-12-16T12:00:00Z',status:balance===0?'paid':paid?'partial':'pending',void_reason:null,payments:[]});
const payment={id:2,amount:300,method:'sinpe',reference:'',created_at:'2026-12-16T13:00:00Z',cash_movement_id:null,voided_at:null,void_reason:null};
const ok=(data:any)=>({ok:true,json:async()=>data});

describe('Cuentas por pagar',()=>{
  let pos:PosPayables, fetchMock:ReturnType<typeof vi.fn>;
  beforeEach(()=>{
    vi.stubGlobal('sessionStorage',{getItem:()=>''});
    fetchMock=vi.fn();
    vi.stubGlobal('fetch',fetchMock);
    pos=new PosPayables({markForCheck(){}} as any);
    pos.api='https://example.test/pos-api';pos.businessId=1;
  });
  afterEach(()=>{pos.ngOnDestroy();vi.unstubAllGlobals();});
  it('registra una deuda con solo el nombre y monto, y conserva el identificador al reintentar',async()=>{
    pos.debt.name='  Proveedor ABC  ';pos.debt.amount=1000;
    expect(pos.validDebt).toBe(true);
    const key=pos.debt.key;
    fetchMock.mockRejectedValueOnce(new Error('Respuesta perdida')).mockResolvedValueOnce(ok(account()));
    await pos.create();
    expect(pos.error).toContain('Respuesta perdida');
    expect(pos.debt.key).toBe(key);
    await pos.create();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(JSON.parse(fetchMock.mock.calls[1][1].body));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).creditor_name).toBe('Proveedor ABC');
    expect(pos.selected?.balance).toBe(1000);
    expect(pos.debt.key).not.toBe(key);
  });
  it('impide abonar más del saldo y verifica caja solo para efectivo de caja',async()=>{
    const c=account();pos.select(c);
    const f=pos.forms[c.id];f.amount=1001;
    expect(pos.validPayment(c)).toBe(false);
    f.amount=300;f.fromRegister=true;
    expect(pos.validPayment(c)).toBe(false);
    pos.hasRegister=true;expect(pos.validPayment(c)).toBe(true);
    pos.hasRegister=false;f.method='sinpe';expect(pos.validPayment(c)).toBe(true);
    const result={...account(700,300),payments:[payment]};
    fetchMock.mockResolvedValueOnce(ok({account:result,payment}));
    const key=f.key;
    await pos.pay(c);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({request_key:key,amount:300,method:'sinpe',from_register:false});
    expect(pos.selected?.balance).toBe(700);
    expect(pos.receipt?.id).toBe(2);
    expect(pos.forms[c.id].key).not.toBe(key);
  });
  it('mantiene saldo cero e historial visibles al saldar una cuenta',async()=>{
    const c=account();pos.select(c);pos.forms[c.id].amount=1000;
    fetchMock.mockResolvedValueOnce(ok({account:account(0,1000),payment:{...payment,amount:1000}}));
    await pos.pay(c);
    expect(pos.filter).toBe('all');expect(pos.pendingCount).toBe(0);
    expect(pos.accounts[0].status).toBe('paid');expect(pos.notice).toContain('saldada');
  });
});
