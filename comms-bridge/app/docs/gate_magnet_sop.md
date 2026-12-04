# VVU Field Technician SOP — Gate Magnet & Security Reed Switch Maintenance

## 1. Safety Alert & Immediate Field Action
⚠️ **GATE MAGNET / REED SWITCH WARNING**: If Anne's gate or a perimeter gate opens without a code, the security reed switch or gate magnet contact has suffered alignment drift, contact welding, or power drop.

## 2. Technical Diagnostics for Gate Magnet / Reed Switch Failures
- **Reed Switch Function**: A magnetic reed switch consists of two ferromagnetic flexible contacts inside a sealed glass capsule. When a magnetic field approaches, the contacts pull together (Normally Open -> Closed).
- **Failure Mode A: Magnet Misalignment / Air Gap Violation**: If the physical distance between magnet and sensor exceeds **15 mm**, the magnetic flux density drops below threshold, causing intermittent triggers or opening without authorization.
- **Failure Mode B: Contact Welding / Sticky Reed**: High transient current from inductive lock solenoids can weld reed contacts together or magnetize the leads.
- **Failure Mode C: Power Drop / Solenoid Release**: A battery drop below 11.0V DC causes electromagnetic gate hold-down magnets to disengage automatically (fail-safe mode), letting gates swing open without entering a PIN.

## 3. Step-by-Step Field Resolution Protocol
1. **Check LED Status on VVU Box v1**: Verify if Board 1 indicates `GATE_ALARM` or `VOLTAGE_LOW` (< 11.1V).
2. **Inspect Air Gap**: Ensure physical distance between gate magnet and reed switch block is $\le 8\text{ mm}$ when closed.
3. **Test Reed Continuity**: Disconnect sensor leads from terminal block. Use multimeter in continuity mode—bring magnet close. Resistance must drop to $< 0.5\,\Omega$. Replace sensor if $> 2\,\Omega$ or stuck closed.
4. **Inspect Lock Power Supply**: Verify TP4056 / 12V UPS rail voltage. If battery depleted, charge via front USB-C port.
5. **Verify Hardware HMAC Log**: Check local `ReplayCertificate` log to confirm no physical tampering occurred on the enclosure box.
