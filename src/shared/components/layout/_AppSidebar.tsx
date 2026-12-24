'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as React from 'react';

import type { CompanyListItem } from '@/modules/companies/features/list/actions.server';
import type { SidebarPermissions } from '@/shared/actions/sidebar';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/shared/components/ui/collapsible';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from '@/shared/components/ui/sidebar';
import type { WorkspaceId } from '@/shared/lib/workspaces';
import { getWorkspaceForModule, resolveEffectiveWorkspace } from '@/shared/lib/workspaces';
import { _CompanyDisplay } from './_CompanyDisplay';
import { _CompanySelector } from './_CompanySelector';
import {
  type NavItem,
  type NavItemWithSub,
  type NavSubGroup,
  getNavConfig,
  navMain,
  navSecondary,
} from './nav-config';
import { _NavUser } from './nav/_NavUser';

interface AppSidebarProps extends React.ComponentProps<typeof Sidebar> {
  companies: CompanyListItem[];
  activeCompany: CompanyListItem;
  isSingleMode?: boolean;
  permissions: SidebarPermissions;
  activeWorkspace: WorkspaceId;
  accessibleWorkspaces: WorkspaceId[];
}

export function _AppSidebar({
  companies,
  activeCompany,
  isSingleMode = false,
  permissions,
  activeWorkspace,
  accessibleWorkspaces,
  ...props
}: AppSidebarProps) {
  const pathname = usePathname();
  const effectiveWorkspace = resolveEffectiveWorkspace(
    pathname,
    accessibleWorkspaces,
    activeWorkspace
  );
  const navConfig = getNavConfig(isSingleMode, activeCompany.id);

  const isActive = (href: string) => {
    if (href === '/dashboard') {
      return pathname === '/dashboard';
    }
    return pathname.startsWith(href);
  };

  // Determinar si algún subitem de un collapsible está activo
  const hasActiveSubItem = (items: NavItem[]) => {
    return items.some((item) => isActive(item.href));
  };

  // Determinar si algún item de los subgrupos está activo
  const hasActiveInSubGroups = (subGroups: NavSubGroup[]) => {
    return subGroups.some((group) => hasActiveSubItem(group.items));
  };

  // Determinar si un subgrupo tiene algún item activo
  const hasActiveInSubGroup = (subGroup: NavSubGroup) => {
    return hasActiveSubItem(subGroup.items);
  };

  // ========================================
  // Funciones de filtrado por permisos
  // ========================================

  // Verificar si puede ver un item (permiso RBAC + espacio de trabajo)
  const canViewItem = (item: NavItem): boolean => {
    // Items sin módulo (transversales) ⇒ espacio Gestión.
    if (getWorkspaceForModule(item.module) !== effectiveWorkspace) return false;
    if (item.module === null || item.module === undefined) return true;
    return permissions[item.module] === true;
  };

  // Filtrar items que el usuario puede ver
  const filterItems = (items: NavItem[]): NavItem[] => {
    return items.filter(canViewItem);
  };

  // Filtrar items con subitems en navMain
  const filterNavMainItems = (items: NavItemWithSub[]): NavItemWithSub[] => {
    return items
      .map((item) => ({
        ...item,
        items: item.items ? filterItems(item.items) : undefined,
        subGroups: item.subGroups ? filterSubGroups(item.subGroups) : undefined,
      }))
      .filter((item) => {
        // Si tiene subGroups, debe tener al menos uno visible
        if (item.subGroups) {
          return item.subGroups.length > 0;
        }
        // Si tiene items, debe tener al menos uno visible
        if (item.items) {
          return item.items.length > 0;
        }
        // Si no tiene items ni subGroups, verificar si es visible directamente
        return item.href ? canViewItem(item as NavItem) : true;
      });
  };

  // Filtrar subgrupos - solo mostrar si tiene al menos un item visible
  const filterSubGroups = (subGroups: NavSubGroup[]): NavSubGroup[] => {
    return subGroups
      .map((group) => ({
        ...group,
        items: filterItems(group.items),
      }))
      .filter((group) => group.items.length > 0);
  };

  // Filtrar config - solo mostrar si tiene al menos un item/subgrupo visible
  const filterNavConfig = (config: NavItemWithSub[]): NavItemWithSub[] => {
    return config
      .map((item) => ({
        ...item,
        items: item.items ? filterItems(item.items) : undefined,
        subGroups: item.subGroups ? filterSubGroups(item.subGroups) : undefined,
      }))
      .filter((item) => (item.items?.length ?? 0) > 0 || (item.subGroups?.length ?? 0) > 0);
  };

  // Aplicar filtros
  const filteredNavMain = filterNavMainItems(navMain);
  const filteredNavConfig = filterNavConfig(navConfig);

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        {isSingleMode ? (
          <_CompanyDisplay company={activeCompany} />
        ) : (
          <_CompanySelector companies={companies} activeCompany={activeCompany} />
        )}
      </SidebarHeader>

      <SidebarContent>
        {/* Main Navigation - Solo mostrar si hay items */}
        {filteredNavMain.length > 0 && (
          <SidebarGroup>
            <SidebarGroupLabel>Principal</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {filteredNavMain.map((item) => (
                  <React.Fragment key={item.title}>
                    {/* Si tiene subitems simples, renderizar como collapsible */}
                    {item.items ? (
                      <Collapsible
                        asChild
                        defaultOpen={hasActiveSubItem(item.items)}
                        className="group/collapsible"
                      >
                        <SidebarMenuItem>
                          <CollapsibleTrigger asChild>
                            <SidebarMenuButton tooltip={item.title}>
                              {item.icon && <item.icon className="size-4" />}
                              <span>{item.title}</span>
                              <ChevronRight className="ml-auto size-4 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                            </SidebarMenuButton>
                          </CollapsibleTrigger>
                          <CollapsibleContent>
                            <SidebarMenuSub>
                              {item.items.map((subItem) => (
                                <SidebarMenuSubItem key={subItem.href}>
                                  {subItem.disabled ? (
                                    <span className="flex h-7 min-w-0 items-center gap-2 overflow-hidden rounded-md px-2 text-sidebar-foreground opacity-50 cursor-not-allowed text-sm">
                                      {subItem.title}
                                    </span>
                                  ) : (
                                    <SidebarMenuSubButton asChild isActive={isActive(subItem.href)}>
                                      <Link href={subItem.href}>
                                        <span>{subItem.title}</span>
                                      </Link>
                                    </SidebarMenuSubButton>
                                  )}
                                </SidebarMenuSubItem>
                              ))}
                            </SidebarMenuSub>
                          </CollapsibleContent>
                        </SidebarMenuItem>
                      </Collapsible>
                    ) : item.subGroups ? (
                      /* Si tiene subgrupos, renderizar como collapsible con subgrupos anidados */
                      <Collapsible
                        asChild
                        defaultOpen={hasActiveInSubGroups(item.subGroups)}
                        className="group/collapsible"
                      >
                        <SidebarMenuItem>
                          <CollapsibleTrigger asChild>
                            <SidebarMenuButton tooltip={item.title}>
                              {item.icon && <item.icon className="size-4" />}
                              <span>{item.title}</span>
                              <ChevronRight className="ml-auto size-4 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                            </SidebarMenuButton>
                          </CollapsibleTrigger>
                          <CollapsibleContent>
                            <SidebarMenuSub>
                              {item.subGroups.map((subGroup) => (
                                <Collapsible
                                  key={subGroup.title}
                                  asChild
                                  defaultOpen={hasActiveInSubGroup(subGroup)}
                                  className="group/subgroup"
                                >
                                  <SidebarMenuSubItem>
                                    <CollapsibleTrigger asChild>
                                      <SidebarMenuSubButton className="cursor-pointer font-medium">
                                        <subGroup.icon className="size-3.5" />
                                        <span>{subGroup.title}</span>
                                        <ChevronRight className="ml-auto size-3 transition-transform duration-200 group-data-[state=open]/subgroup:rotate-90" />
                                      </SidebarMenuSubButton>
                                    </CollapsibleTrigger>
                                    <CollapsibleContent>
                                      <div className="ml-4 border-l pl-2 mt-1 space-y-0.5">
                                        {subGroup.items.map((subGroupItem) => (
                                          <SidebarMenuSubButton
                                            key={subGroupItem.href}
                                            asChild
                                            isActive={isActive(subGroupItem.href)}
                                            className="h-7"
                                          >
                                            {subGroupItem.disabled ? (
                                              <span className="flex items-center text-sidebar-foreground opacity-50 cursor-not-allowed">
                                                <span className="text-xs">
                                                  {subGroupItem.title}
                                                </span>
                                              </span>
                                            ) : (
                                              <Link href={subGroupItem.href}>
                                                <span className="text-xs">
                                                  {subGroupItem.title}
                                                </span>
                                              </Link>
                                            )}
                                          </SidebarMenuSubButton>
                                        ))}
                                      </div>
                                    </CollapsibleContent>
                                  </SidebarMenuSubItem>
                                </Collapsible>
                              ))}
                            </SidebarMenuSub>
                          </CollapsibleContent>
                        </SidebarMenuItem>
                      </Collapsible>
                    ) : (
                      /* Si no tiene subitems ni subgrupos, renderizar como item simple */
                      <SidebarMenuItem>
                        {item.disabled ? (
                          <SidebarMenuButton
                            tooltip={`${item.title} (Próximamente)`}
                            disabled
                            className="opacity-50 cursor-not-allowed"
                          >
                            {item.icon && <item.icon className="size-4" />}
                            <span>{item.title}</span>
                          </SidebarMenuButton>
                        ) : (
                          <SidebarMenuButton
                            asChild
                            tooltip={item.title}
                            isActive={item.href ? isActive(item.href) : false}
                          >
                            <Link href={item.href!}>
                              {item.icon && <item.icon className="size-4" />}
                              <span>{item.title}</span>
                            </Link>
                          </SidebarMenuButton>
                        )}
                      </SidebarMenuItem>
                    )}
                  </React.Fragment>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}

        {/* Configuration with Collapsible Items and SubGroups - Solo mostrar si hay items */}
        {filteredNavConfig.length > 0 && (
          <SidebarGroup>
            <SidebarGroupLabel>Configuración</SidebarGroupLabel>
            <SidebarMenu>
              {filteredNavConfig.map((item) => (
                <Collapsible
                  key={item.title}
                  asChild
                  defaultOpen={
                    (item.items && hasActiveSubItem(item.items)) ||
                    (item.subGroups && hasActiveInSubGroups(item.subGroups))
                  }
                  className="group/collapsible"
                >
                  <SidebarMenuItem>
                    <CollapsibleTrigger asChild>
                      <SidebarMenuButton tooltip={item.title}>
                        {item.icon && <item.icon className="size-4" />}
                        <span>{item.title}</span>
                        <ChevronRight className="ml-auto size-4 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                      </SidebarMenuButton>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <SidebarMenuSub>
                        {/* Renderizar items simples */}
                        {item.items?.map((subItem) => (
                          <SidebarMenuSubItem key={subItem.href}>
                            {subItem.disabled ? (
                              <span className="flex h-7 min-w-0 items-center gap-2 overflow-hidden rounded-md px-2 text-sidebar-foreground opacity-50 cursor-not-allowed text-sm">
                                {subItem.title}
                              </span>
                            ) : (
                              <SidebarMenuSubButton asChild isActive={isActive(subItem.href)}>
                                <Link href={subItem.href}>
                                  <span>{subItem.title}</span>
                                </Link>
                              </SidebarMenuSubButton>
                            )}
                          </SidebarMenuSubItem>
                        ))}

                        {/* Renderizar subgrupos colapsables */}
                        {item.subGroups?.map((subGroup) => (
                          <Collapsible
                            key={subGroup.title}
                            asChild
                            defaultOpen={hasActiveInSubGroup(subGroup)}
                            className="group/subgroup"
                          >
                            <SidebarMenuSubItem>
                              <CollapsibleTrigger asChild>
                                <SidebarMenuSubButton className="cursor-pointer font-medium">
                                  <subGroup.icon className="size-3.5" />
                                  <span>{subGroup.title}</span>
                                  <ChevronRight className="ml-auto size-3 transition-transform duration-200 group-data-[state=open]/subgroup:rotate-90" />
                                </SidebarMenuSubButton>
                              </CollapsibleTrigger>
                              <CollapsibleContent>
                                <div className="ml-4 border-l pl-2 mt-1 space-y-0.5">
                                  {subGroup.items.map((subGroupItem) => (
                                    <SidebarMenuSubButton
                                      key={subGroupItem.href}
                                      asChild
                                      isActive={isActive(subGroupItem.href)}
                                      className="h-7"
                                    >
                                      <Link href={subGroupItem.href}>
                                        <span className="text-xs">{subGroupItem.title}</span>
                                      </Link>
                                    </SidebarMenuSubButton>
                                  ))}
                                </div>
                              </CollapsibleContent>
                            </SidebarMenuSubItem>
                          </Collapsible>
                        ))}
                      </SidebarMenuSub>
                    </CollapsibleContent>
                  </SidebarMenuItem>
                </Collapsible>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        )}

        {/* Secondary Navigation */}
        <SidebarGroup className="mt-auto">
          <SidebarGroupContent>
            <SidebarMenu>
              {navSecondary.map((item) => (
                <SidebarMenuItem key={item.href}>
                  {item.disabled ? (
                    <SidebarMenuButton
                      tooltip={`${item.title} (Próximamente)`}
                      disabled
                      className="opacity-50 cursor-not-allowed"
                    >
                      {item.icon && <item.icon className="size-4" />}
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                  ) : (
                    <SidebarMenuButton asChild tooltip={item.title}>
                      <Link href={item.href}>
                        {item.icon && <item.icon className="size-4" />}
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <_NavUser />
      </SidebarFooter>
    </Sidebar>
  );
}
