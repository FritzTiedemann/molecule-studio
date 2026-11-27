"""Probe the bundled Psi4 basis/ECP behavior, independently of UI policy."""
import os, pathlib, sys, json
root=pathlib.Path(__file__).resolve().parents[1];prefix=root/'runtime/quantum'
os.environ['PSIDATADIR']=str(prefix/'Library/share/psi4')
handles=[os.add_dll_directory(str(p)) for p in (prefix/'Library/bin',prefix)]
import psi4, numpy as np
out=root/'.test-data/qmbasis417';out.mkdir(parents=True,exist_ok=True)
os.chdir(out);os.environ['PSI_SCRATCH']=str(out)
psi4.core.set_output_file(str(out/'psi4.log'),False);psi4.set_num_threads(2);psi4.set_memory('1 GB')
checks=[]
for symbol,charge in [('Br',-1),('I',-1),('Xe',0),('Se',-2),('Zn',2),('Au',1)]:
 for basis in ['sto-3g','def2-svp','def2-svpd']:
  try:
   mol=psi4.geometry(f'{charge} 1\n{symbol} 0 0 0\nunits angstrom\nsymmetry c1\nno_com\nno_reorient')
   b=psi4.core.BasisSet.build(mol,'BASIS',basis)
   row=dict(element=symbol,basis=basis,nbf=b.nbf(),ecp=b.n_ecp_core())
   if basis=='def2-svp':
    psi4.set_options({'basis':basis,'reference':'rhf','scf_type':'pk','e_convergence':1e-8,'maxiter':150})
    energy,wfn=psi4.energy('scf',molecule=mol,return_wfn=True)
    potential=np.asarray(psi4.core.ESPPropCalc(wfn).compute_esp_over_grid_in_memory(psi4.core.Matrix.from_array(np.array([[100.,0,0]]))))
    row.update(energy=energy,electrons=wfn.nalpha()+wfn.nbeta(),Z=mol.Z(0),trueZ=mol.true_atomic_number(0),esp=potential.tolist(),expected=charge*.529177210903/100)
   checks.append(row);print(row,flush=True)
  except Exception as e:checks.append(dict(element=symbol,basis=basis,error=str(e)));print(symbol,basis,str(e)[-250:],flush=True)
json.dump(checks,open(out/'report.json','w',encoding='utf-8'),indent=2)
