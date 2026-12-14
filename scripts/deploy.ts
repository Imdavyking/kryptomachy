import { ethers } from "hardhat";

async function main() {
  // 1. KryptomachyChips (KCHIP): the ERC-7984 confidential token duels are wagered in.
  const Chips = await ethers.getContractFactory("KryptomachyChips");
  const chips = await Chips.deploy();
  await chips.waitForDeployment();
  const chipsAddress = await chips.getAddress();
  console.log("KryptomachyChips (ERC-7984) deployed to:", chipsAddress);

  // 2. Kryptomachy, wired to the chips token it escrows stakes in.
  const Kryptomachy = await ethers.getContractFactory("Kryptomachy");
  const contract = await Kryptomachy.deploy(chipsAddress);
  await contract.waitForDeployment();
  const duelAddress = await contract.getAddress();
  console.log("Kryptomachy deployed to:", duelAddress);

  console.log("\nSet these in frontend/.env:");
  console.log(`VITE_CONTRACT_ADDRESS=${duelAddress}`);
  console.log(`VITE_CHIPS_ADDRESS=${chipsAddress}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
