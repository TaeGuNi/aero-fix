import { getPrisma } from "./database.js";

export interface AssetManagerRecord {
	ownerName: string;
	contactName: string;
	role: string;
	linkedinUrl?: string;
	email?: string;
}

export interface OutreachCampaignRecord {
	managerId: number;
	nNumber: string;
	sentDate: string;
	templateId: string;
	status: string;
}

export async function upsertAssetManager(manager: AssetManagerRecord): Promise<number> {
	const prisma = getPrisma();
	const existing = await prisma.assetManager.findFirst({
		where: { ownerName: manager.ownerName, contactName: manager.contactName },
	});

	if (existing) {
		await prisma.assetManager.update({
			where: { id: existing.id },
			data: {
				role: manager.role,
				linkedinUrl: manager.linkedinUrl ?? existing.linkedinUrl,
				email: manager.email ?? existing.email,
			},
		});
		return existing.id;
	}

	const created = await prisma.assetManager.create({
		data: {
			ownerName: manager.ownerName,
			contactName: manager.contactName,
			role: manager.role,
			linkedinUrl: manager.linkedinUrl,
			email: manager.email,
		},
	});
	return created.id;
}

export async function insertOutreachCampaign(campaign: OutreachCampaignRecord): Promise<void> {
	const prisma = getPrisma();
	await prisma.outreachCampaign.create({
		data: {
			managerId: campaign.managerId,
			nNumber: campaign.nNumber,
			sentDate: campaign.sentDate,
			templateId: campaign.templateId,
			status: campaign.status,
		},
	});
}

export async function updateCampaignStatus(id: number, status: string): Promise<void> {
	const prisma = getPrisma();
	await prisma.outreachCampaign.update({
		where: { id },
		data: { status },
	});
}
