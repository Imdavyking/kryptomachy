import { ethers } from "hardhat";

async function main() {
  const Kryptomachy = await ethers.getContractFactory("Kryptomachy");
  const contract = await Kryptomachy.deploy();
  await contract.waitForDeployment();
  console.log("Kryptomachy deployed to:", await contract.getAddress());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
