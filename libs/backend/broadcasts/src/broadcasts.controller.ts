import { broadcastsApi, type InputOf } from '@app/contracts';
import { CurrentUser, Input, type Principal, Route } from '@app/core';
import { pageById } from '@app/database';
import { Controller } from '@nestjs/common';
import type { Broadcast } from './broadcast.entity';
import { BroadcastsService } from './broadcasts.service';

@Controller()
export class BroadcastsController {
  constructor(private readonly broadcasts: BroadcastsService) {}

  @Route(broadcastsApi.list)
  async list(@Input() { query }: InputOf<typeof broadcastsApi.list>) {
    return pageById(await this.broadcasts.list(query), query.limit, toView);
  }

  @Route(broadcastsApi.get)
  async get(@Input() { params }: InputOf<typeof broadcastsApi.get>) {
    return toView(await this.broadcasts.get(params.id));
  }

  @Route(broadcastsApi.create)
  async create(@Input() { body }: InputOf<typeof broadcastsApi.create>, @CurrentUser() user: Principal) {
    return toView(await this.broadcasts.create(body, user.userId));
  }

  @Route(broadcastsApi.update)
  async update(@Input() { params, body }: InputOf<typeof broadcastsApi.update>) {
    return toView(await this.broadcasts.update(params.id, body));
  }

  @Route(broadcastsApi.send)
  async send(@Input() { params }: InputOf<typeof broadcastsApi.send>, @CurrentUser() user: Principal) {
    return toView(await this.broadcasts.send(params.id, user.userId));
  }

  @Route(broadcastsApi.cancel)
  async cancel(@Input() { params }: InputOf<typeof broadcastsApi.cancel>, @CurrentUser() user: Principal) {
    return toView(await this.broadcasts.cancel(params.id, user.userId));
  }

  @Route(broadcastsApi.remove)
  remove(@Input() { params }: InputOf<typeof broadcastsApi.remove>) {
    return this.broadcasts.remove(params.id);
  }
}

const toView = ({ total, delivered, failed, audienceLocale, ...broadcast }: Broadcast) => ({
  ...broadcast,
  audience: { locale: audienceLocale ?? null },
  deliveries: { total, delivered, failed },
  createdBy: broadcast.createdBy ?? null,
  startedAt: broadcast.startedAt ?? null,
  finishedAt: broadcast.finishedAt ?? null,
});
